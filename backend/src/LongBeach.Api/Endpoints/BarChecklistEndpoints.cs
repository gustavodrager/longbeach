using System.Security.Claims;
using LongBeach.Application.Bar;
using LongBeach.Contracts.Bar;
using LongBeach.Domain.Bar;
using LongBeach.Domain.Identity;

namespace LongBeach.Api.Endpoints;

public static class BarChecklistEndpoints
{
    public static IEndpointRouteBuilder MapBarChecklistEndpoints(this IEndpointRouteBuilder endpoints)
    {
        // Whoever works at the Bar marks the day; only the owners decide what is on the list.
        var list = endpoints.MapGroup("/api/v1/bar/checklist").WithTags("Bar · Checklist").RequireAuthorization(SystemPermissions.BarSalesRead);
        list.MapGet("", (IBarChecklist s, CancellationToken ct) => s.Today(ct));
        list.MapPut("/items/{id:guid}/check", (Guid id, ChecklistCheckInput input, HttpContext h, IBarChecklist s, CancellationToken ct) => s.Check(id, input, Actor(h), ct));
        list.MapPost("/items", async (ChecklistEntryInput input, HttpContext h, IBarChecklist s, CancellationToken ct) =>
            Owner(h) ? Results.Ok(await s.Add(input, Actor(h), ct)) : Denied());
        list.MapDelete("/items/{id:guid}", async (Guid id, HttpContext h, IBarChecklist s, CancellationToken ct) =>
            Owner(h) ? Results.Ok(await s.Remove(id, Actor(h), ct)) : Denied());
        return endpoints;
    }
    // Set by the session validation for the owner accounts only; it is not a claim of the token.
    private static bool Owner(HttpContext h) => h.User.HasClaim("can_manage_staff", "true");
    private static IResult Denied() => Results.Json(new { message = "Somente os donos podem mudar os itens do checklist." }, statusCode: StatusCodes.Status403Forbidden);
    private static Guid Actor(HttpContext h) => Guid.TryParse(h.User.FindFirstValue(ClaimTypes.NameIdentifier) ?? h.User.FindFirstValue("sub"), out var id) && id != Guid.Empty ? id : throw new BarRuleException("Sessão sem operador válido.");
}
