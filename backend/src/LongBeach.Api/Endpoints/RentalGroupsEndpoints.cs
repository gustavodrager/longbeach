using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using LongBeach.Application.Operations;
using LongBeach.Contracts.Operations;
using LongBeach.Domain.Identity;
namespace LongBeach.Api.Endpoints;

public static class RentalGroupsEndpoints
{
    public static IEndpointRouteBuilder MapRentalGroupsEndpoints(this IEndpointRouteBuilder endpoints)
    {
        var groups = endpoints.MapGroup("/api/v1/rentals/groups/{groupId:guid}").WithTags("Mensalistas").RequireAuthorization(Access(SystemPermissions.ProjectsRead));
        groups.MapGet("/months/{month}/preview", async (Guid groupId, string month, IRentalGroups service, HttpContext http, CancellationToken ct) => await Guard(async () =>
        {
            var preview = await service.Preview(groupId, month, ct);
            return Results.Ok(Finance(http, false) ? preview : preview with { Amount = null });
        }));
        groups.MapPost("/months", async (Guid groupId, RentalMonthInput input, IRentalGroups service, HttpContext http, CancellationToken ct) => await Guard(async () =>
        {
            // The monthly charge is created automatically whenever the user may write finance entries.
            var saved = await service.Generate(groupId, input with { CreateCharge = Finance(http, true) }, ct);
            return Results.Content(OperationalRecordAccess.VisiblePayload(saved.GetRawText(), "rentalMonths", Finance(http, false)), "application/json");
        })).RequireAuthorization(Access(SystemPermissions.ProjectsWrite));
        return endpoints;
    }
    private static AuthorizationPolicy Access(params string[] permissions) => new AuthorizationPolicyBuilder().RequireAuthenticatedUser().RequireAssertion(context =>
        !context.User.HasClaim("requires_first_access", "true") && permissions.All(p => context.User.HasClaim("permission", p))).Build();
    private static bool Finance(HttpContext http, bool write) => http.User.HasClaim("permission", SystemPermissions.FinanceRead) && (!write || http.User.HasClaim("permission", SystemPermissions.FinanceWrite));
    private static async Task<IResult> Guard(Func<Task<IResult>> action)
    { try { return await action(); } catch (RentalRuleException error) { return Results.Json(new { message = error.Message }, statusCode: error.Conflict ? 409 : 400); } }
}
