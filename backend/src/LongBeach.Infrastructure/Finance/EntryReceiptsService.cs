using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using LongBeach.Application.Abstractions;
using LongBeach.Application.Finance;
using LongBeach.Application.Operations;
using LongBeach.Contracts.Finance;
using LongBeach.Domain.Auditing;
using LongBeach.Domain.Operations;
using LongBeach.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace LongBeach.Infrastructure.Finance;

/// <summary>
/// Recebimento manual de lançamentos Receber. Segue o molde de <see cref="ExpensesService.Pay"/>: lock único das operações,
/// versão otimista, chave de operação com impressão digital, diário imutável e auditoria com antes e depois.
/// </summary>
public sealed class EntryReceiptsService(LongBeachDbContext db, IAuditContext audit, TimeProvider clock) : IEntryReceipts
{
    private sealed record JournalRecord(Guid EntryId, string Type, Guid? ReversesId, decimal Amount, DateOnly ReceivedDate, string Method,
        string? Notes, string? Reason, Guid ActorId, string Fingerprint, DateTimeOffset RecordedAtUtc);

    private static string Serialize<T>(T value) => JsonSerializer.Serialize(value, EntryReceiptRules.Json);
    private static string Hash<T>(T value) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(Serialize(value))));
    private static JsonObject Body(OperationalRecord row) => JsonNode.Parse(row.Payload)!.AsObject();
    private static int Version(JsonObject body) => body["version"]?.GetValue<int>() ?? 0;
    private Guid Actor => audit.UserId ?? throw new EntryReceiptRuleException("A sessão precisa identificar quem registrou a operação.");
    private Task Lock(CancellationToken ct) => db.Database.ExecuteSqlRawAsync("SELECT pg_advisory_xact_lock(724031904)", ct);

    private async Task<OperationalRecord> Find(Guid id, CancellationToken ct)
    {
        var row = await db.OperationalRecords.SingleOrDefaultAsync(x => x.Id == id && x.Kind == "financeEntries", ct);
        return row ?? throw new EntryReceiptRuleException("Lançamento não encontrado.");
    }

    public async Task<EntryReceiptHistory> History(Guid entryId, CancellationToken ct) => await ToHistory(await Find(entryId, ct), ct);

    public async Task<EntryReceiptHistory> Receive(Guid entryId, EntryReceiptInput input, CancellationToken ct)
    {
        input = EntryReceiptRules.Normalize(input, ArenaClock.Today(clock));
        var fingerprint = Hash(new { EntryId = entryId, input.Amount, input.ReceivedDate, input.Method, input.Notes });
        await using var tx = await db.Database.BeginTransactionAsync(ct); await Lock(ct);
        var record = await Find(entryId, ct); var body = Body(record);
        if (await Replay(input.OperationId, entryId, fingerprint, EntryReceiptRules.ReceiptType, ct)) return await ToHistory(record, ct);
        if (Version(body) != input.Version) throw new EntryReceiptRuleException("O lançamento mudou. Atualize os dados antes de registrar o recebimento.", true);
        EntryReceiptRules.EnsureCanReceive(body, input.Amount);
        var before = Snapshot(body);
        body["status"] = "Pago";
        body["paidDate"] = input.ReceivedDate.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
        body["version"] = checked(Version(body) + 1);
        body[EntryReceiptRules.MarkerField] = new JsonObject
        {
            ["id"] = input.OperationId.ToString(), ["method"] = input.Method,
            ["receivedDate"] = input.ReceivedDate.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture)
        };
        record.Update(record.Name, body.ToJsonString());
        db.Add(new OperationalRecord(input.OperationId, EntryReceiptRules.Kind, entryId.ToString(), Serialize(new JournalRecord(
            entryId, EntryReceiptRules.ReceiptType, null, input.Amount, input.ReceivedDate, input.Method, input.Notes, null, Actor, fingerprint, clock.GetUtcNow()))));
        Audit("EntryReceiptRecorded", entryId, new { input.OperationId, input.Amount, input.ReceivedDate, input.Method, NotesRecorded = input.Notes is not null, Before = before, After = Snapshot(body) });
        await db.SaveChangesAsync(ct); await tx.CommitAsync(ct);
        return await ToHistory(record, ct);
    }

    public async Task<EntryReceiptHistory> Reverse(Guid entryId, Guid receiptId, EntryReceiptReversalInput input, CancellationToken ct)
    {
        input = EntryReceiptRules.Normalize(input);
        var fingerprint = Hash(new { EntryId = entryId, ReceiptId = receiptId, input.Reason });
        await using var tx = await db.Database.BeginTransactionAsync(ct); await Lock(ct);
        var record = await Find(entryId, ct); var body = Body(record);
        if (await Replay(input.OperationId, entryId, fingerprint, EntryReceiptRules.ReversalType, ct)) return await ToHistory(record, ct);
        if (Version(body) != input.Version) throw new EntryReceiptRuleException("O lançamento mudou. Atualize os dados antes de estornar.", true);
        var marker = body[EntryReceiptRules.MarkerField] as JsonObject;
        if (marker is null || marker["id"]?.ToString() != receiptId.ToString())
            throw new EntryReceiptRuleException("Este recebimento já foi estornado ou não é o recebimento ativo do lançamento.", true);
        var original = await db.OperationalRecords.SingleOrDefaultAsync(x => x.Id == receiptId && x.Kind == EntryReceiptRules.Kind, ct)
            ?? throw new EntryReceiptRuleException("Recebimento não encontrado.");
        var journal = JsonSerializer.Deserialize<JournalRecord>(original.Payload, EntryReceiptRules.Json)!;
        var before = Snapshot(body);
        body["status"] = "Pendente";
        body["paidDate"] = "";
        body["version"] = checked(Version(body) + 1);
        body.Remove(EntryReceiptRules.MarkerField);
        record.Update(record.Name, body.ToJsonString());
        db.Add(new OperationalRecord(input.OperationId, EntryReceiptRules.Kind, entryId.ToString(), Serialize(new JournalRecord(
            entryId, EntryReceiptRules.ReversalType, receiptId, journal.Amount, journal.ReceivedDate, journal.Method, null, input.Reason, Actor, fingerprint, clock.GetUtcNow()))));
        Audit("EntryReceiptReversed", entryId, new { input.OperationId, ReceiptId = receiptId, journal.Amount, ReasonRecorded = true, Before = before, After = Snapshot(body) });
        await db.SaveChangesAsync(ct); await tx.CommitAsync(ct);
        return await ToHistory(record, ct);
    }

    /// <summary>Repetir a mesma operação devolve o estado atual; reutilizar a chave em outra operação é conflito.</summary>
    private async Task<bool> Replay(Guid operationId, Guid entryId, string fingerprint, string type, CancellationToken ct)
    {
        var previous = await db.OperationalRecords.SingleOrDefaultAsync(x => x.Id == operationId, ct);
        if (previous is null) return false;
        var journal = previous.Kind == EntryReceiptRules.Kind ? JsonSerializer.Deserialize<JournalRecord>(previous.Payload, EntryReceiptRules.Json) : null;
        if (journal is null || journal.EntryId != entryId || journal.Type != type || journal.Fingerprint != fingerprint)
            throw new EntryReceiptRuleException("Esta chave já foi usada em outra operação.", true);
        return true;
    }

    private static object Snapshot(JsonObject body) => new
    {
        Status = body["status"]?.ToString(), PaidDate = body["paidDate"]?.ToString(),
        Amount = body["amount"] is JsonValue value && value.TryGetValue<decimal>(out var amount) ? amount : (decimal?)null, Version = Version(body)
    };

    private async Task<EntryReceiptHistory> ToHistory(OperationalRecord record, CancellationToken ct)
    {
        var body = Body(record);
        var rows = await db.OperationalRecords.AsNoTracking().Where(x => x.Kind == EntryReceiptRules.Kind && x.Name == record.Id.ToString()).ToListAsync(ct);
        var entries = rows.Select(row => (Row: row, Journal: JsonSerializer.Deserialize<JournalRecord>(row.Payload, EntryReceiptRules.Json)!))
            .OrderBy(x => x.Journal.RecordedAtUtc).ThenBy(x => x.Journal.Type, StringComparer.Ordinal).ToList();
        var reversed = entries.Where(x => x.Journal.ReversesId.HasValue).Select(x => x.Journal.ReversesId!.Value).ToHashSet();
        var items = entries.Select(x => new EntryReceiptItem(x.Row.Id, x.Journal.Type, x.Journal.ReversesId, x.Journal.Amount, x.Journal.ReceivedDate,
            x.Journal.Method, x.Journal.Notes, x.Journal.Reason, x.Journal.ActorId, x.Journal.RecordedAtUtc, reversed.Contains(x.Row.Id))).ToList();
        var amount = body["amount"] is JsonValue value && value.TryGetValue<decimal>(out var parsed) ? parsed : 0m;
        return new EntryReceiptHistory(record.Id, Version(body), body["status"]?.ToString() ?? "", amount, body["paidDate"]?.ToString() ?? "", items);
    }

    private void Audit(string action, Guid id, object details) =>
        db.AuditLogs.Add(AuditLog.Create(Actor, action, "FinanceEntry", id.ToString(), Serialize(details), audit.IpAddress, audit.UserAgent, audit.CorrelationId, clock.GetUtcNow()));
}
