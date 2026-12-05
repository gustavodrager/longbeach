using System.Security.Claims;
using LongBeach.Application.Bar;
using LongBeach.Contracts.Bar;
using LongBeach.Domain.Bar;
using LongBeach.Domain.Identity;

namespace LongBeach.Api.Endpoints;

public static class BarShoppingListEndpoints
{
    public static IEndpointRouteBuilder MapBarShoppingListEndpoints(this IEndpointRouteBuilder endpoints)
    {
        // A team reminder list: whoever works at the Bar can add and settle entries.
        var list = endpoints.MapGroup("/api/v1/bar/shopping-list").WithTags("Bar · Lista de compras").RequireAuthorization(SystemPermissions.BarSalesRead);
        list.MapGet("", (IBarShoppingList s, CancellationToken ct) => s.Get(ct));
        list.MapPost("", (ShoppingItemInput input, HttpContext h, IBarShoppingList s, CancellationToken ct) => s.Add(input, Actor(h), ct));
        list.MapPost("/{id:guid}/{action}", (Guid id, string action, HttpContext h, IBarShoppingList s, CancellationToken ct) => s.Change(id, action, Actor(h), ct));
        return endpoints;
    }
    private static Guid Actor(HttpContext h) => Guid.TryParse(h.User.FindFirstValue(ClaimTypes.NameIdentifier) ?? h.User.FindFirstValue("sub"), out var id) && id != Guid.Empty ? id : throw new BarRuleException("Sessão sem operador válido.");
}
