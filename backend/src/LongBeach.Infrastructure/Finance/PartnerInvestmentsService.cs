using System.Text.Json;
using System.Text.Json.Nodes;
using LongBeach.Application.Abstractions;
using LongBeach.Application.Finance;
using LongBeach.Contracts.Finance;
using LongBeach.Domain.Auditing;
using LongBeach.Domain.Operations;
using LongBeach.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace LongBeach.Infrastructure.Finance;

public sealed class PartnerInvestmentsService(LongBeachDbContext db, IExpenses expenses, IAuditContext audit, TimeProvider clock) : IPartnerInvestments
{
    private sealed record Saved(PartnerInvestmentInput Input, string PartnerName, string Status, string? CancellationReason, Guid? SourceExpenseId, int Version);
    private static string Serialize<T>(T value) => JsonSerializer.Serialize(value, ExpenseRules.Json);
    private static Saved Read(OperationalRecord row) => JsonSerializer.Deserialize<Saved>(row.Payload, ExpenseRules.Json)!;
    private static PartnerInvestmentRow Row(Guid id, Saved data) => new(id, data.Input.Description, data.Input.Amount, data.Input.InvestedDate,
        data.Input.PartnerId, data.PartnerName, data.Input.Category, data.Input.Notes, data.Status, data.CancellationReason, data.SourceExpenseId, data.Version);
    private Guid Actor => audit.UserId ?? throw new ExpenseRuleException("A sessão precisa identificar quem registrou a operação.");
    // Same lock as the expenses: a conversion and a reimbursement cannot use the same balance.
    private Task Lock(CancellationToken ct) => db.Database.ExecuteSqlRawAsync("SELECT pg_advisory_xact_lock(724031904)", ct);

    public async Task<PartnerInvestmentOverview> Overview(CancellationToken ct)
    {
        await using var snapshot = await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.RepeatableRead, ct);
        var records = await db.OperationalRecords.AsNoTracking().Where(x => x.Kind == PartnerInvestmentRules.RecordKind).ToListAsync(ct);
        var investments = records.Select(x => Row(x.Id, Read(x))).OrderByDescending(x => x.InvestedDate).ThenBy(x => x.Id).ToArray();
        var converted = investments.Where(x => x.SourceExpenseId is not null).Select(x => x.SourceExpenseId!.Value).ToHashSet();
        var reimbursements = new List<ExpenseRow>();
        for (var page = 1; ; page++)
        {
            var result = await expenses.List("Partners", "All", null, page, 100, ct);
            reimbursements.AddRange(result.Items.Where(x => !converted.Contains(x.Id)));
            if (page * 100 >= result.Total) break;
        }
        var partners = (await expenses.Options(ct)).Partners;
        await snapshot.CommitAsync(ct);
        return new(investments, reimbursements.ToArray(), partners);
    }

    public async Task<PartnerInvestmentRow> Create(Guid id, PartnerInvestmentInput input, CancellationToken ct)
    {
        if (id == Guid.Empty) throw new ExpenseRuleException("Informe a chave do investimento.");
        input = PartnerInvestmentRules.Normalize(input, ExpenseRules.Today(clock));
        await using var tx = await db.Database.BeginTransactionAsync(ct); await Lock(ct);
        var existing = await db.OperationalRecords.SingleOrDefaultAsync(x => x.Id == id, ct);
        if (existing is not null)
        {
            if (existing.Kind != PartnerInvestmentRules.RecordKind || Read(existing).Input != input)
                throw new ExpenseRuleException("Esta chave já foi usada com outros dados. Abra o registro existente.", true);
            return Row(id, Read(existing));
        }
        var partner = await db.OperationalRecords.SingleOrDefaultAsync(x => x.Id == input.PartnerId && x.Kind == ExpenseRules.PartnerKind, ct)
            ?? throw new ExpenseRuleException("Sócio não encontrado. Cadastre seu nome antes de continuar.");
        var data = new Saved(input, partner.Name, "Active", null, null, 1);
        db.Add(new OperationalRecord(id, PartnerInvestmentRules.RecordKind, input.Description, Serialize(data)));
        Audit("PartnerInvestmentCreated", id, new { input.Amount, input.InvestedDate, input.PartnerId });
        await db.SaveChangesAsync(ct); await tx.CommitAsync(ct); return Row(id, data);
    }

    public async Task<PartnerInvestmentRow> Cancel(Guid id, PartnerInvestmentCancelInput input, CancellationToken ct)
    {
        var reason = ExpenseRules.Required(input.Reason, 500, "o motivo do cancelamento");
        await using var tx = await db.Database.BeginTransactionAsync(ct); await Lock(ct);
        var record = await db.OperationalRecords.SingleOrDefaultAsync(x => x.Id == id && x.Kind == PartnerInvestmentRules.RecordKind, ct)
            ?? throw new ExpenseRuleException("Investimento não encontrado.");
        var data = Read(record);
        if (data.Status == "Canceled" && data.CancellationReason == reason && data.Version == input.Version + 1) return Row(id, data);
        if (data.Status != "Active" || data.Version != input.Version) throw new ExpenseRuleException("O investimento mudou. Atualize os dados antes de cancelar.", true);
        data = data with { Status = "Canceled", CancellationReason = reason, Version = data.Version + 1 };
        record.Update(record.Name, Serialize(data));
        Audit("PartnerInvestmentCanceled", id, new { data.Input.Amount, data.Input.PartnerId, ReasonRecorded = true });
        await db.SaveChangesAsync(ct); await tx.CommitAsync(ct); return Row(id, data);
    }

    public async Task<PartnerInvestmentRow> ConvertExpense(Guid expenseId, PartnerInvestmentConvertInput input, CancellationToken ct)
    {
        await using var tx = await db.Database.BeginTransactionAsync(ct); await Lock(ct);
        var saved = await db.OperationalRecords.Where(x => x.Kind == PartnerInvestmentRules.RecordKind).ToListAsync(ct);
        if (saved.FirstOrDefault(x => Read(x).SourceExpenseId == expenseId) is { } previous) return Row(previous.Id, Read(previous));
        var record = await db.OperationalRecords.SingleOrDefaultAsync(x => x.Id == expenseId && x.Kind == "financeEntries", ct)
            ?? throw new ExpenseRuleException("Despesa não encontrada.");
        var body = JsonNode.Parse(record.Payload)!.AsObject();
        var metadata = body["expense"]?.Deserialize<ExpenseMetadata>(ExpenseRules.Json);
        PartnerInvestmentRules.Convertible(metadata, body["status"]?.ToString() ?? "");
        var version = body["version"]?.GetValue<int>() ?? 0;
        if (version != input.Version) throw new ExpenseRuleException("A despesa mudou. Atualize os dados antes de continuar.", true);
        var notes = body["notes"]?.ToString();
        var data = new Saved(new(record.Name, body["amount"]!.GetValue<decimal>(), metadata!.ExpenseDate, metadata.PartnerId!.Value, metadata.Category,
            string.IsNullOrWhiteSpace(notes) ? null : notes), metadata.PartnerName ?? "Sócio", "Active", null, expenseId, 1);
        // The original payable stays in the history, closed, with its attachments.
        body["status"] = "Cancelado"; body["expenseCancellationReason"] = PartnerInvestmentRules.ConvertedReason; body["version"] = checked(version + 1);
        record.Update(record.Name, body.ToJsonString());
        var id = Guid.NewGuid();
        db.Add(new OperationalRecord(id, PartnerInvestmentRules.RecordKind, record.Name, Serialize(data)));
        Audit("PartnerInvestmentConverted", id, new { SourceExpenseId = expenseId, data.Input.Amount, data.Input.PartnerId });
        await db.SaveChangesAsync(ct); await tx.CommitAsync(ct); return Row(id, data);
    }

    private void Audit(string action, Guid id, object details) => db.AuditLogs.Add(AuditLog.Create(Actor, action, "PartnerInvestment", id.ToString(),
        Serialize(details), audit.IpAddress, audit.UserAgent, audit.CorrelationId, clock.GetUtcNow()));
}
