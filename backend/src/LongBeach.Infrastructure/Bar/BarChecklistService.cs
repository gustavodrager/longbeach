using System.Data;
using System.Globalization;
using System.Text.Json;
using LongBeach.Application.Abstractions;
using LongBeach.Application.Bar;
using LongBeach.Application.Operations;
using LongBeach.Contracts.Bar;
using LongBeach.Domain.Auditing;
using LongBeach.Domain.Bar;
using LongBeach.Domain.Operations;
using LongBeach.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace LongBeach.Infrastructure.Bar;

/// <summary>Daily Bar routine. The list of tasks is permanent; the marks belong to one arena day.</summary>
public sealed class BarChecklistService(LongBeachDbContext db, IAuditContext audit, TimeProvider time) : IBarChecklist
{
    public const string Kind = "barChecklist";
    private const string ItemsName = "items";
    private const int MaxItems = 50;
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    private sealed record Entry(Guid Id, string Title);
    private sealed record Catalog(Entry[] Items);
    private sealed record Mark(Guid ItemId, Guid By, DateTimeOffset AtUtc);
    private sealed record Day(Mark[] Marks);

    private string Date() => ArenaClock.Today(time).ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);

    public async Task<ChecklistResponse> Today(CancellationToken ct)
    {
        var date = Date();
        var items = (await Read<Catalog>(ItemsName, ct))?.Items ?? [];
        var marks = ((await Read<Day>(date, ct))?.Marks ?? []).ToDictionary(x => x.ItemId);
        var people = marks.Values.Select(x => x.By).Distinct().ToArray();
        var names = await db.Users.AsNoTracking().Where(x => people.Contains(x.Id)).ToDictionaryAsync(x => x.Id, x => x.Name, ct);
        return new(date, items.Select(item => marks.TryGetValue(item.Id, out var mark)
            ? new ChecklistEntryResponse(item.Id, item.Title, true, names.GetValueOrDefault(mark.By, "Equipe"), mark.AtUtc)
            : new ChecklistEntryResponse(item.Id, item.Title, false, null, null)).ToArray());
    }

    public Task<ChecklistResponse> Add(ChecklistEntryInput input, Guid actor, CancellationToken ct)
    {
        var title = input.Title?.Trim() ?? "";
        if (input.Id == Guid.Empty || title.Length is < 1 or > 160)
            throw new BarRuleException("Escreva o item com até 160 letras.");
        return Change(ItemsName, new Catalog([]), catalog =>
        {
            // The screen chooses the id, so repeating a request whose response was lost adds nothing.
            var existing = catalog.Items.SingleOrDefault(x => x.Id == input.Id);
            if (existing is not null)
                return existing.Title == title ? null : throw new BarRuleException("Esta identificação já foi usada em outro item. Atualize a lista.", 409);
            if (catalog.Items.Length >= MaxItems) throw new BarRuleException($"A lista aceita até {MaxItems} itens.");
            return new Catalog([.. catalog.Items, new Entry(input.Id, title)]);
        }, "BarChecklistItemAdded", actor, new { input.Id, Title = title }, ct);
    }

    public Task<ChecklistResponse> Remove(Guid id, Guid actor, CancellationToken ct) =>
        Change(ItemsName, new Catalog([]), catalog =>
        {
            var existing = catalog.Items.SingleOrDefault(x => x.Id == id) ?? throw new BarRuleException("Item não encontrado.", 404);
            return new Catalog(catalog.Items.Where(x => x != existing).ToArray());
        }, "BarChecklistItemRemoved", actor, new { Id = id }, ct);

    public async Task<ChecklistResponse> Check(Guid id, ChecklistCheckInput input, Guid actor, CancellationToken ct)
    {
        var date = Date();
        // A screen left open overnight must not mark the new day with yesterday's tasks.
        if (input.Date != date) throw new BarRuleException("O dia mudou. Atualize a lista antes de marcar.", 409);
        var items = (await Read<Catalog>(ItemsName, ct))?.Items ?? [];
        var item = items.SingleOrDefault(x => x.Id == id) ?? throw new BarRuleException("Item não encontrado.", 404);
        return await Change(date, new Day([]), day =>
        {
            // The wanted state is sent, not a toggle: a repeated request leaves the mark as it is.
            if (day.Marks.Any(x => x.ItemId == id) == input.Checked) return null;
            return new Day(input.Checked
                ? [.. day.Marks, new Mark(id, actor, time.GetUtcNow())]
                : day.Marks.Where(x => x.ItemId != id).ToArray());
        }, input.Checked ? "BarChecklistChecked" : "BarChecklistUnchecked", actor, new { Id = id, item.Title, Date = date }, ct);
    }

    private async Task<T?> Read<T>(string name, CancellationToken ct) where T : class
    {
        var payload = await db.OperationalRecords.AsNoTracking().Where(x => x.Kind == Kind && x.Name == name)
            .Select(x => x.Payload).SingleOrDefaultAsync(ct);
        return payload is null ? null : JsonSerializer.Deserialize<T>(payload, Json);
    }

    /// <summary>Reads, changes and writes one record under a lock, so two phones never overwrite each other.</summary>
    private async Task<ChecklistResponse> Change<T>(string name, T empty, Func<T, T?> change, string action, Guid actor, object detail, CancellationToken ct) where T : class
    {
        await using (var tx = await db.Database.BeginTransactionAsync(IsolationLevel.ReadCommitted, ct))
        {
            await db.Database.ExecuteSqlRawAsync("SELECT pg_advisory_xact_lock(724031921)", ct);
            var record = await db.OperationalRecords.SingleOrDefaultAsync(x => x.Kind == Kind && x.Name == name, ct);
            var next = change(record is null ? empty : JsonSerializer.Deserialize<T>(record.Payload, Json)!);
            if (next is not null)
            {
                var payload = JsonSerializer.Serialize(next, Json);
                if (record is null) db.OperationalRecords.Add(record = new OperationalRecord(Guid.NewGuid(), Kind, name, payload));
                else record.Update(name, payload);
                db.AuditLogs.Add(AuditLog.Create(actor, action, "OperationalRecord", record.Id.ToString(),
                    JsonSerializer.Serialize(detail, Json), audit.IpAddress, audit.UserAgent, audit.CorrelationId, time.GetUtcNow()));
                await db.SaveChangesAsync(ct);
                await tx.CommitAsync(ct);
            }
        }
        return await Today(ct);
    }
}
