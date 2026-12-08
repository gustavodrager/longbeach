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
    private sealed record Saved(PartnerInvestmentInput Input, string PartnerName, string Status, string? CancellationReason, Guid? SourceExpenseId, int Version,
        Guid? ReturnedExpenseId = null);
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

    public async Task<PartnerInvestmentRow> Update(Guid id, PartnerRecordUpdateInput input, CancellationToken ct)
    {
        var next = PartnerInvestmentRules.Normalize(AsInvestment(input), ExpenseRules.Today(clock));
        await using var tx = await db.Database.BeginTransactionAsync(ct); await Lock(ct);
        var record = await Investment(id, ct); var data = Read(record);
        if (data.Status == "Active" && data.Version == input.Version + 1 && data.Input == next) return Row(id, data);
        if (data.Status != "Active" || data.Version != input.Version) throw new ExpenseRuleException("O investimento mudou. Atualize os dados antes de salvar.", true);
        if (data.Input == next) return Row(id, data);
        var changes = Changes(data.Input, next);
        var partnerName = next.PartnerId == data.Input.PartnerId ? data.PartnerName : (await Partner(next.PartnerId, ct)).Name;
        data = data with { Input = next, PartnerName = partnerName, Version = data.Version + 1 };
        record.Update(next.Description, Serialize(data));
        Audit("PartnerInvestmentUpdated", id, new { changes });
        await db.SaveChangesAsync(ct); await tx.CommitAsync(ct); return Row(id, data);
    }

    public async Task<ExpenseDetail> ToReimbursement(Guid id, PartnerInvestmentConvertInput input, CancellationToken ct)
    {
        await using var tx = await db.Database.BeginTransactionAsync(ct); await Lock(ct);
        var record = await Investment(id, ct); var data = Read(record);
        if (data.ReturnedExpenseId is { } previous) { await tx.CommitAsync(ct); return await expenses.Detail(previous, ct); }
        if (data.Status != "Active" || data.Version != input.Version) throw new ExpenseRuleException("O investimento mudou. Atualize os dados antes de continuar.", true);
        var expenseId = Guid.NewGuid();
        var owed = ExpenseRules.Normalize(new ExpenseInput(data.Input.Description, data.Input.Amount, data.Input.InvestedDate, Category: data.Input.Category,
            PaidBy: "Partner", PartnerId: data.Input.PartnerId, Origin: "Arena", Notes: data.Input.Notes), ExpenseRules.Today(clock));
        var payload = ExpensesService.Payload(expenseId, owed, data.PartnerName, owed.Beneficiary, owed.Reference, 0m, ExpensesService.Hash(owed));
        db.Add(new OperationalRecord(expenseId, "financeEntries", owed.Description, payload.ToJsonString()));
        data = data with { Status = "Canceled", CancellationReason = PartnerInvestmentRules.ReturnedReason, ReturnedExpenseId = expenseId, Version = data.Version + 1 };
        record.Update(record.Name, Serialize(data));
        Audit("PartnerInvestmentReturned", id, new { ReturnedExpenseId = expenseId, data.Input.Amount, data.Input.PartnerId });
        AuditExpense("ExpenseCreatedFromInvestment", expenseId, new { InvestmentId = id, owed.Amount, owed.PartnerId });
        await db.SaveChangesAsync(ct); await tx.CommitAsync(ct); return await expenses.Detail(expenseId, ct);
    }

    public async Task<ExpenseDetail> UpdateReimbursement(Guid expenseId, PartnerRecordUpdateInput input, CancellationToken ct)
    {
        var next = PartnerInvestmentRules.Normalize(AsInvestment(input), ExpenseRules.Today(clock));
        await using (var tx = await db.Database.BeginTransactionAsync(ct))
        {
            await Lock(ct);
            var (record, body, metadata) = await Payable(expenseId, ct);
            PartnerInvestmentRules.Correctable(metadata, body["status"]?.ToString() ?? "");
            var current = new PartnerInvestmentInput(record.Name, body["amount"]!.GetValue<decimal>(), metadata!.ExpenseDate, metadata.PartnerId!.Value, metadata.Category,
                string.IsNullOrWhiteSpace(body["notes"]?.ToString()) ? null : body["notes"]!.ToString());
            var version = body["version"]?.GetValue<int>() ?? 0;
            // A retried save whose answer was lost finds the data already applied.
            if (!(version == input.Version + 1 && current == next))
            {
                if (version != input.Version) throw new ExpenseRuleException("O lançamento mudou. Atualize os dados antes de salvar.", true);
                if (current != next)
                {
                    PartnerInvestmentRules.KeepsPurchase(metadata, current.Description, current.Amount, next);
                    var partnerName = next.PartnerId == current.PartnerId ? metadata.PartnerName : (await Partner(next.PartnerId, ct)).Name;
                    body["name"] = next.Description; body["amount"] = next.Amount; body["notes"] = next.Notes;
                    body["dueDate"] = (metadata.DueDate ?? next.InvestedDate).ToString("yyyy-MM-dd");
                    if (metadata.ReferenceMonth is null) body["month"] = next.InvestedDate.ToString("yyyy-MM");
                    body["expense"] = JsonSerializer.SerializeToNode(metadata with { Category = next.Category, ExpenseDate = next.InvestedDate, PartnerId = next.PartnerId, PartnerName = partnerName }, ExpenseRules.Json);
                    body["version"] = checked(version + 1);
                    record.Update(next.Description, body.ToJsonString());
                    AuditExpense("ExpenseUpdated", expenseId, new { changes = Changes(current, next) });
                    await db.SaveChangesAsync(ct);
                }
            }
            await tx.CommitAsync(ct);
        }
        return await expenses.Detail(expenseId, ct);
    }

    public async Task<ExpenseDetail> CancelReimbursement(Guid expenseId, PartnerInvestmentCancelInput input, CancellationToken ct)
    {
        var reason = ExpenseRules.Required(input.Reason, 500, "o motivo do cancelamento");
        await using (var tx = await db.Database.BeginTransactionAsync(ct))
        {
            await Lock(ct);
            var (record, body, metadata) = await Payable(expenseId, ct);
            var state = body["status"]?.ToString() ?? ""; var version = body["version"]?.GetValue<int>() ?? 0;
            if (!(state == "Cancelado" && version == input.Version + 1 && body["expenseCancellationReason"]?.ToString() == reason))
            {
                PartnerInvestmentRules.Cancelable(metadata, state);
                if (version != input.Version) throw new ExpenseRuleException("O lançamento mudou. Atualize os dados antes de cancelar.", true);
                body["status"] = "Cancelado"; body["expenseCancellationReason"] = reason; body["version"] = checked(version + 1);
                record.Update(record.Name, body.ToJsonString());
                AuditExpense("ExpenseCanceled", expenseId, new { Amount = body["amount"]!.GetValue<decimal>(), ReasonRecorded = true });
                await db.SaveChangesAsync(ct);
            }
            await tx.CommitAsync(ct);
        }
        return await expenses.Detail(expenseId, ct);
    }

    public async Task<PartnerRecordHistoryEntry[]> History(Guid id, CancellationToken ct)
    {
        var key = id.ToString();
        var logs = await db.AuditLogs.AsNoTracking().Where(x => x.ResourceId == key && (x.Resource == "PartnerInvestment" || x.Resource == "Expense")).ToListAsync(ct);
        var actors = logs.Where(x => x.ActorUserId is not null).Select(x => x.ActorUserId!.Value).Distinct().ToArray();
        var names = await db.Users.AsNoTracking().Where(x => actors.Contains(x.Id)).ToDictionaryAsync(x => x.Id, x => x.Name, ct);
        var partners = (await expenses.Options(ct)).Partners.ToDictionary(x => x.Id.ToString(), x => x.Name);
        string? Shown(string field, string? value) => field == "partner" && value is not null && partners.TryGetValue(value, out var name) ? name : value;
        return logs.OrderByDescending(x => x.OccurredAtUtc).Select(x =>
        {
            var changes = JsonNode.Parse(x.MetadataJson)?["changes"]?.Deserialize<PartnerRecordChange[]>(ExpenseRules.Json) ?? [];
            return new PartnerRecordHistoryEntry(x.OccurredAtUtc, x.ActorUserId is { } actor && names.TryGetValue(actor, out var name) ? name : "Sistema", x.Action,
                changes.Select(c => c with { Before = Shown(c.Field, c.Before), After = Shown(c.Field, c.After) }).ToArray());
        }).ToArray();
    }

    private static PartnerInvestmentInput AsInvestment(PartnerRecordUpdateInput input) =>
        new(input.Description, input.Amount, input.Date, input.PartnerId, input.Category, input.Notes);
    private async Task<OperationalRecord> Investment(Guid id, CancellationToken ct) =>
        await db.OperationalRecords.SingleOrDefaultAsync(x => x.Id == id && x.Kind == PartnerInvestmentRules.RecordKind, ct)
            ?? throw new ExpenseRuleException("Investimento não encontrado.");
    private async Task<OperationalRecord> Partner(Guid id, CancellationToken ct) =>
        await db.OperationalRecords.SingleOrDefaultAsync(x => x.Id == id && x.Kind == ExpenseRules.PartnerKind, ct)
            ?? throw new ExpenseRuleException("Sócio não encontrado. Cadastre seu nome antes de continuar.");
    private async Task<(OperationalRecord Record, JsonObject Body, ExpenseMetadata? Metadata)> Payable(Guid id, CancellationToken ct)
    {
        var record = await db.OperationalRecords.SingleOrDefaultAsync(x => x.Id == id && x.Kind == "financeEntries", ct)
            ?? throw new ExpenseRuleException("Despesa não encontrada.");
        var body = JsonNode.Parse(record.Payload)!.AsObject();
        return (record, body, body["expense"]?.Deserialize<ExpenseMetadata>(ExpenseRules.Json));
    }
    // Free text (description and notes) may name people, so the trail records only that it changed.
    private static PartnerRecordChange[] Changes(PartnerInvestmentInput before, PartnerInvestmentInput after)
    {
        var changes = new List<PartnerRecordChange>();
        if (before.Description != after.Description) changes.Add(new("description", null, null));
        if (before.Amount != after.Amount) changes.Add(new("amount", before.Amount.ToString("0.00", System.Globalization.CultureInfo.InvariantCulture), after.Amount.ToString("0.00", System.Globalization.CultureInfo.InvariantCulture)));
        if (before.InvestedDate != after.InvestedDate) changes.Add(new("date", before.InvestedDate.ToString("yyyy-MM-dd"), after.InvestedDate.ToString("yyyy-MM-dd")));
        if (before.PartnerId != after.PartnerId) changes.Add(new("partner", before.PartnerId.ToString(), after.PartnerId.ToString()));
        if (before.Category != after.Category) changes.Add(new("category", before.Category, after.Category));
        if (before.Notes != after.Notes) changes.Add(new("notes", null, null));
        return changes.ToArray();
    }

    private void Audit(string action, Guid id, object details) => Log("PartnerInvestment", action, id, details);
    private void AuditExpense(string action, Guid id, object details) => Log("Expense", action, id, details);
    private void Log(string resource, string action, Guid id, object details) => db.AuditLogs.Add(AuditLog.Create(Actor, action, resource, id.ToString(),
        Serialize(details), audit.IpAddress, audit.UserAgent, audit.CorrelationId, clock.GetUtcNow()));
}
