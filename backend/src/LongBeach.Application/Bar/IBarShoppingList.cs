using LongBeach.Contracts.Bar;

namespace LongBeach.Application.Bar;

public interface IBarShoppingList
{
    Task<ShoppingListResponse> Get(CancellationToken ct);
    Task<ShoppingListResponse> Add(ShoppingItemInput input, Guid actor, CancellationToken ct);
    Task<ShoppingListResponse> Change(Guid id, string action, Guid actor, CancellationToken ct);
}
