using LongBeach.Contracts.Customers;
using LongBeach.Domain.Customers;
using Microsoft.EntityFrameworkCore;

namespace LongBeach.Infrastructure.Customers;

public sealed partial class CustomerService
{
    private const int MaxLeadRows = 200;

    /// <summary>
    /// Brings contacts from another source in as pending customers. Each row keeps its source reference in Origin,
    /// so sending the same file again never repeats a contact, and a phone that already belongs to a customer is skipped.
    /// </summary>
    public async Task<ImportLeadsResult> ImportLeads(ImportLeadsInput input, CancellationToken ct)
    {
        var origin = Customer.Text(input.Origin, 20, "Origem");
        Require(input.Rows is { Count: >= 1 and <= MaxLeadRows }, $"Envie de 1 a {MaxLeadRows} contatos por vez.");
        var references = input.Rows.Select(row => Customer.Text(row.Reference, 16, "Referência")).ToArray();
        Require(references.Distinct(StringComparer.OrdinalIgnoreCase).Count() == references.Length, "Há referências repetidas no arquivo.");
        var hash = Fingerprint(new { input = input with { Preview = false }, origin });
        if (input.Preview) return await PlanLeads(input, origin, references, create: false, ct);
        return await Write(async () => await Replay<ImportLeadsResult>(input.OperationId, "leads", hash, ct)
            ?? Remember(input.OperationId, "leads", hash, await PlanLeads(input, origin, references, create: true, ct)), ct);
    }

    private async Task<ImportLeadsResult> PlanLeads(ImportLeadsInput input, string origin, string[] references, bool create, CancellationToken ct)
    {
        // A contact merged into another customer keeps its origin on the alias, so sending the file again still finds it.
        var everyone = await db.Set<Customer>().AsNoTracking().Select(x => new { x.Id, x.Name, x.Phone, x.Origin, x.MergedIntoId }).ToListAsync(ct);
        var names = everyone.ToDictionary(x => x.Id, x => x.Name);
        string Canonical(Guid id, int hops = 0) => everyone.First(x => x.Id == id) is { MergedIntoId: Guid next } && hops < 64 ? Canonical(next, hops + 1) : names[id];
        var byOrigin = new Dictionary<string, string>();
        foreach (var row in everyone) byOrigin.TryAdd(row.Origin, Canonical(row.Id));
        var byPhone = new Dictionary<string, string>();
        foreach (var row in everyone.Where(x => x.MergedIntoId == null)) if (Customer.PhoneKey(row.Phone) is { Length: > 0 } key) byPhone.TryAdd(key, row.Name);
        var results = new List<LeadRowResult>();
        for (var index = 0; index < input.Rows.Count; index++)
        {
            var row = input.Rows[index]; var stored = $"{origin} · {references[index]}";
            var lead = Customer.Lead(row.Name, row.Phone, row.Email, stored);
            var key = Customer.PhoneKey(lead.Phone);
            if (byOrigin.TryGetValue(stored, out var imported)) { results.Add(new(references[index], lead.Name, "AlreadyImported", imported)); continue; }
            if (key.Length > 0 && byPhone.TryGetValue(key, out var owner)) { results.Add(new(references[index], lead.Name, "SamePhone", owner)); continue; }
            if (key.Length > 0) byPhone[key] = lead.Name;
            if (create) db.Add(lead);
            results.Add(new(references[index], lead.Name, "New", null));
        }
        return new(!create, results.Count(x => x.State == "New"), results.Count(x => x.State == "SamePhone"), results.Count(x => x.State == "AlreadyImported"), results);
    }
}
