using System.Text.Json.Nodes;
using LongBeach.Application.Customers;
using LongBeach.Application.Finance;
using LongBeach.Application.Operations;
using LongBeach.Contracts.Finance;
using LongBeach.Infrastructure.Customers;
using LongBeach.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace LongBeach.Infrastructure.Finance;

/// <summary>
/// Lista enxuta de lançamentos a receber para o balcão (ADR-029, D2). O lançamento não guarda o cliente: ele é derivado da
/// origem (reserva, matrícula ou mensalidade do grupo), como na tela A receber do Gestor. Só leitura; nada aqui altera dados.
/// Devolve apenas o necessário para localizar e receber: sem observações, anexos, despesas ou lançamentos a pagar.
/// </summary>
public sealed class OpenReceivablesService(LongBeachDbContext db, ICustomerRegistry customers, TimeProvider clock) : IOpenReceivables
{
    private sealed record Owner(string Name, bool Registered);

    private static string Text(JsonObject body, string key) => body[key]?.ToString() ?? "";
    private static Guid? Id(string value) => Guid.TryParse(value, out var id) && id != Guid.Empty ? id : null;
    private static string Normalize(string value) => string.Join(' ', value.Split(' ', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)).ToLowerInvariant();

    public async Task<OpenReceivablesPage> List(string? search, int page, int pageSize, CancellationToken ct)
    {
        page = Math.Max(1, page); pageSize = Math.Clamp(pageSize, 1, 50);
        var today = ArenaClock.Today(clock);
        var entries = (await db.OperationalRecords.AsNoTracking().Where(x => x.Kind == "financeEntries").ToListAsync(ct))
            .Select(x => (x.Id, Body: JsonNode.Parse(x.Payload)!.AsObject()))
            .Where(x => EntryReceiptRules.IsOpen(x.Body)).ToList();
        var owners = await Owners(entries.Select(x => x.Body).ToList(), ct);

        var items = entries.Select(x =>
        {
            owners.TryGetValue(x.Id, out var owner);
            var due = DateOnly.TryParseExact(Text(x.Body, "dueDate"), "yyyy-MM-dd", out var parsed) ? parsed : today;
            return new OpenReceivable(x.Id, x.Body["version"]?.GetValue<int>() ?? 0, Text(x.Body, "name"), Text(x.Body, "origin"),
                owner?.Name ?? "", owner?.Registered ?? false, x.Body["amount"]?.GetValue<decimal>() ?? 0m,
                due.ToString("yyyy-MM-dd"), Math.Max(0, today.DayNumber - due.DayNumber));
        });

        var query = Normalize(search ?? "");
        if (query.Length > 0) items = items.Where(x => Normalize(x.CustomerName + " " + x.Description).Contains(query, StringComparison.Ordinal));
        var ordered = items.OrderBy(x => x.DueDate, StringComparer.Ordinal).ThenBy(x => x.CustomerName, StringComparer.CurrentCultureIgnoreCase)
            .ThenBy(x => x.Description, StringComparer.CurrentCultureIgnoreCase).ToList();
        return new(ordered.Skip((page - 1) * pageSize).Take(pageSize).ToList(), ordered.Count, page, pageSize);
    }

    private async Task<Dictionary<Guid, JsonObject>> Load(string kind, IEnumerable<Guid> ids, CancellationToken ct)
    {
        var wanted = ids.Distinct().ToArray();
        var loaded = new Dictionary<Guid, JsonObject>();
        if (wanted.Length == 0) return loaded;
        foreach (var row in await db.OperationalRecords.AsNoTracking().Where(x => x.Kind == kind && wanted.Contains(x.Id)).ToListAsync(ct))
            loaded[row.Id] = JsonNode.Parse(await CustomerOperationalRecords.ProjectAsync(customers, kind, row.Id, row.Payload, ct))!.AsObject();
        return loaded;
    }

    private async Task<Dictionary<Guid, Owner>> Owners(IReadOnlyList<JsonObject> entries, CancellationToken ct)
    {
        IEnumerable<Guid> Sources(string kind) => entries.Where(x => Text(x, "sourceKind") == kind).Select(x => Id(Text(x, "sourceId"))).OfType<Guid>();
        var reservations = await Load("reservations", Sources("reservations"), ct);
        var enrollments = await Load("enrollments", Sources("enrollments"), ct);
        var students = await Load("students", enrollments.Values.Select(x => Id(Text(x, "studentId"))).OfType<Guid>(), ct);
        var months = await Load("rentalMonths", Sources("rentalMonths"), ct);
        var groups = await Load("rentalGroups", months.Values.Select(x => Id(Text(x, "rentalGroupId"))).OfType<Guid>(), ct);

        Owner? OwnerOf(string kind, Guid source)
        {
            if (kind == "reservations" && reservations.TryGetValue(source, out var reservation))
                return new(Text(reservation, "customerName") is { Length: > 0 } customer ? customer : Text(reservation, "name"), Id(Text(reservation, "customerId")) is not null);
            if (kind == "enrollments" && enrollments.TryGetValue(source, out var enrollment) && Id(Text(enrollment, "studentId")) is Guid studentId && students.TryGetValue(studentId, out var student))
                return new(Text(student, "name"), Id(Text(student, "customerId")) is not null);
            if (kind == "rentalMonths" && months.TryGetValue(source, out var month) && Id(Text(month, "rentalGroupId")) is Guid groupId && groups.TryGetValue(groupId, out var group))
            {
                var organizer = (group["members"] as JsonArray)?.OfType<JsonObject>().FirstOrDefault(x => Text(x, "id") == Text(group, "organizerId"));
                return new(organizer is not null && Text(organizer, "name") is { Length: > 0 } name ? name : Text(group, "name"), organizer is not null && Id(Text(organizer, "customerId")) is not null);
            }
            return null;
        }

        var result = new Dictionary<Guid, Owner>();
        foreach (var entry in entries)
            if (Id(Text(entry, "id")) is Guid entryId && Id(Text(entry, "sourceId")) is Guid sourceId && OwnerOf(Text(entry, "sourceKind"), sourceId) is { } owner)
                result[entryId] = owner;
        return result;
    }
}
