using System.Security.Claims;
using LongBeach.Application.Auth;
using LongBeach.Contracts.Auth;
using LongBeach.Domain.Identity;
using Microsoft.AspNetCore.Authentication;

namespace LongBeach.Api.Endpoints;

/// <summary>Customer self-registration and invitations were removed with the client portal; what remains is
/// the sign-in methods of the logged person.</summary>
public static class ClientAccessEndpoints
{
    private static Guid Actor(HttpContext http) => Guid.Parse(http.User.FindFirstValue(ClaimTypes.NameIdentifier)!);
    private static VerifiedGoogleIdentity? Google(ClaimsPrincipal? principal)
    {
        var subject = principal?.FindFirstValue("sub"); var email = principal?.FindFirstValue("email");
        return principal?.FindFirstValue("email_verified") == "true" && !string.IsNullOrWhiteSpace(subject) && !string.IsNullOrWhiteSpace(email)
            ? new(subject, email, principal?.FindFirstValue("name")) : null;
    }
    public static IEndpointRouteBuilder MapClientAccessEndpoints(this IEndpointRouteBuilder endpoints, bool googleEnabled)
    {
        var me = endpoints.MapGroup("/api/v1/me/auth-methods").RequireAuthorization()
            .AddEndpointFilter(async (context, next) => { context.HttpContext.Response.Headers.CacheControl = "no-store"; return await next(context); });
        me.MapGet("/", async (HttpContext http, IClientAccess access, CancellationToken ct) => Results.Ok(await access.Methods(Actor(http), ct)));
        me.MapPut("/", async (AuthMethodsInput input, HttpContext http, IConfiguration config, IClientAccess access, CancellationToken ct) =>
        {
            if (input.Action == "password" && !config.GetValue("Authentication:Local:Enabled", true)) return Results.StatusCode(403);
            if (input.CurrentPassword?.Length > PasswordPolicy.MaximumLength) return Results.BadRequest();
            VerifiedGoogleIdentity? google = null;
            if (googleEnabled && http.Request.Headers.ContainsKey("X-Google-Id-Token"))
            {
                var result = await http.AuthenticateAsync("Google");
                if (!result.Succeeded || (google = Google(result.Principal)) is null) return Results.BadRequest(new { detail = "Não foi possível confirmar a conta Google. Tente novamente." });
            }
            await access.ChangeMethods(Actor(http), input, google, http.Connection.RemoteIpAddress?.ToString(), ct);
            return Results.NoContent();
        }).RequireRateLimiting("auth-login");
        return endpoints;
    }
}
