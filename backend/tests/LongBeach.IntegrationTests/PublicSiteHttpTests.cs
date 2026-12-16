using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using LongBeach.Application.Public;
using LongBeach.Contracts.Public;
using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.DependencyInjection;

namespace LongBeach.IntegrationTests;

public sealed class PublicSiteHttpTests
{
    [Fact]
    public async Task Visitor_reads_the_three_public_views_without_a_session_and_they_may_be_cached_briefly()
    {
        await using var factory = Factory();
        using var client = factory.CreateClient();
        foreach (var (path, seconds) in new[] { ("/api/v1/public/agenda", 30), ("/api/v1/public/classes", 60), ("/api/v1/public/bar-menu", 120) })
        {
            using var response = await client.GetAsync(path);
            Assert.Equal(HttpStatusCode.OK, response.StatusCode);
            Assert.Equal($"public, max-age={seconds}", response.Headers.CacheControl?.ToString());
            Assert.False(response.Headers.Contains("Set-Cookie"));
            Assert.False(response.Headers.Contains("Pragma"));
        }
        var menu = await (await client.GetAsync("/api/v1/public/bar-menu")).Content.ReadFromJsonAsync<JsonElement>();
        var item = menu.GetProperty("categories")[0].GetProperty("items")[0];
        Assert.Equal(new[] { "name", "price", "unit" }, item.EnumerateObject().Select(p => p.Name).Order().ToArray());
    }

    [Fact]
    public async Task Public_views_cannot_be_used_to_change_anything()
    {
        await using var factory = Factory();
        using var client = factory.CreateClient();
        foreach (var path in new[] { "/api/v1/public/agenda", "/api/v1/public/classes", "/api/v1/public/bar-menu" })
        {
            // Only GET is mapped; other verbs fall to the default policy, which requires a session.
            Assert.Contains((await client.PostAsJsonAsync(path, new { })).StatusCode, new[] { HttpStatusCode.Unauthorized, HttpStatusCode.MethodNotAllowed });
            Assert.Contains((await client.DeleteAsync(path)).StatusCode, new[] { HttpStatusCode.Unauthorized, HttpStatusCode.MethodNotAllowed });
        }
    }

    [Fact]
    public async Task Private_data_stays_closed_next_to_the_public_site()
    {
        await using var factory = Factory();
        using var client = factory.CreateClient();
        foreach (var path in new[] { "/api/v1/operations/courts", "/api/v1/operations/classes", "/api/v1/operations/reservations", "/api/v1/bar/catalog", "/api/v1/bar/products" })
            Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync(path)).StatusCode);
    }

    [Fact]
    public async Task The_public_limit_answers_429_after_a_burst()
    {
        await using var factory = Factory();
        using var client = factory.CreateClient();
        var codes = new List<HttpStatusCode>();
        for (var i = 0; i < 250; i++) codes.Add((await client.GetAsync("/api/v1/public/classes")).StatusCode);
        Assert.Equal(240, codes.Count(code => code == HttpStatusCode.OK));
        Assert.All(codes.Skip(240), code => Assert.Equal(HttpStatusCode.TooManyRequests, code));
    }

    private static Microsoft.AspNetCore.Mvc.Testing.WebApplicationFactory<Program> Factory() =>
        new LongBeachWebApplicationFactory().WithWebHostBuilder(builder => builder.ConfigureServices(services =>
        {
            services.AddScoped<IPublicSite, FakeSite>();
        }));

    private sealed class FakeSite : IPublicSite
    {
        public Task<PublicAgendaResponse> Agenda(int days, CancellationToken ct) => Task.FromResult(new PublicAgendaResponse(DateTimeOffset.UnixEpoch, "2026-12-16", []));
        public Task<PublicClassesResponse> Classes(CancellationToken ct) => Task.FromResult(new PublicClassesResponse(DateTimeOffset.UnixEpoch, []));
        public Task<PublicMenuResponse> Menu(CancellationToken ct) => Task.FromResult(new PublicMenuResponse(DateTimeOffset.UnixEpoch, [new("Bebidas", [new("Água", 5m, "un")])]));
    }
}
