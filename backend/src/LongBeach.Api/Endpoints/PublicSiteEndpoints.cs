using LongBeach.Application.Public;

namespace LongBeach.Api.Endpoints;

/// <summary>
/// Superfície anônima do site da arena (ADR-031). Somente GET, dados já reduzidos pela projeção,
/// limite por IP e cache curto. Não reutiliza os endpoints de demonstração nem as áreas internas.
/// </summary>
public static class PublicSiteEndpoints
{
    public static IEndpointRouteBuilder MapPublicSiteEndpoints(this IEndpointRouteBuilder endpoints)
    {
        var group = endpoints.MapGroup("/api/v1/public").WithTags("Public").AllowAnonymous().RequireRateLimiting("public-site");
        group.MapGet("/agenda", async (int? days, HttpContext http, IPublicSite site, CancellationToken ct) =>
            Cached(http, Results.Ok(await site.Agenda(days ?? 7, ct)), seconds: 30));
        group.MapGet("/classes", async (HttpContext http, IPublicSite site, CancellationToken ct) =>
            Cached(http, Results.Ok(await site.Classes(ct)), seconds: 60));
        group.MapGet("/bar-menu", async (HttpContext http, IPublicSite site, CancellationToken ct) =>
            Cached(http, Results.Ok(await site.Menu(ct)), seconds: 120));
        return endpoints;
    }

    // O middleware global marca /api/v1 como no-store; estes dados são públicos e podem ser guardados por pouco tempo.
    private static IResult Cached(HttpContext http, IResult result, int seconds)
    {
        http.Response.Headers.CacheControl = $"public, max-age={seconds}";
        http.Response.Headers.Remove("Pragma");
        return result;
    }
}
