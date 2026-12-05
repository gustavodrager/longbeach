using LongBeach.Application.Bar;
using LongBeach.Contracts.Bar;
using LongBeach.Domain.Bar;
using LongBeach.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace LongBeach.Infrastructure.Bar;

public sealed class BarShoppingListService(LongBeachDbContext db, TimeProvider time) : IBarShoppingList
{
    private const int RecentDone = 30;

    public async Task<ShoppingListResponse> Get(CancellationToken ct)
    {
        var items = db.Set<BarShoppingItem>().AsNoTracking();
        var open = await items.Where(x => x.State == "Open").OrderByDescending(x => x.Urgent).ThenBy(x => x.CreatedAtUtc).ThenBy(x => x.Id).ToListAsync(ct);
        var done = await items.Where(x => x.State == "Done").OrderByDescending(x => x.ResolvedAtUtc).ThenBy(x => x.Id).Take(RecentDone).ToListAsync(ct);
        var people = open.Concat(done).SelectMany(x => new[] { x.ActorId, x.ResolvedById ?? Guid.Empty }).Distinct().ToArray();
        var names = await db.Users.AsNoTracking().Where(x => people.Contains(x.Id)).ToDictionaryAsync(x => x.Id, x => x.Name, ct);
        ShoppingItemResponse Row(BarShoppingItem x) => new(x.Id, x.Kind, x.Description, x.Details, x.Urgent, x.State,
            names.GetValueOrDefault(x.ActorId, "Equipe"), x.CreatedAtUtc,
            x.ResolvedById is Guid by ? names.GetValueOrDefault(by, "Equipe") : null, x.ResolvedAtUtc);
        return new(open.Select(Row).ToArray(), done.Select(Row).ToArray());
    }

    public async Task<ShoppingListResponse> Add(ShoppingItemInput input, Guid actor, CancellationToken ct)
    {
        var item = new BarShoppingItem(input.Id, input.Kind, input.Description, input.Details, input.Urgent, actor);
        // The screen chooses the id, so repeating a request whose response was lost adds nothing.
        var existing = await db.Set<BarShoppingItem>().AsNoTracking().SingleOrDefaultAsync(x => x.Id == input.Id, ct);
        if (existing is null)
        {
            db.Add(item);
            await db.SaveChangesAsync(ct);
        }
        else if (existing.ActorId != actor || existing.Kind != item.Kind || existing.Description != item.Description
            || existing.Details != item.Details || existing.Urgent != item.Urgent)
            throw new BarRuleException("Esta identificação já foi usada em outro pedido. Atualize a lista.", 409);
        return await Get(ct);
    }

    public async Task<ShoppingListResponse> Change(Guid id, string action, Guid actor, CancellationToken ct)
    {
        var item = await db.Set<BarShoppingItem>().SingleOrDefaultAsync(x => x.Id == id, ct)
            ?? throw new BarRuleException("Pedido não encontrado.", 404);
        switch (action)
        {
            case "done": item.Complete(actor, time.GetUtcNow()); break;
            case "remove": item.Remove(actor, time.GetUtcNow()); break;
            case "reopen": item.Reopen(); break;
            default: throw new BarRuleException("Ação inválida.");
        }
        await db.SaveChangesAsync(ct);
        return await Get(ct);
    }
}
