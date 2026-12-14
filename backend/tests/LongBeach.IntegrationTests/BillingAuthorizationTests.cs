using System.Net;
using System.Net.Http.Headers;
using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Text;
using Microsoft.IdentityModel.Tokens;
namespace LongBeach.IntegrationTests;

public sealed class BillingAuthorizationTests
{
    [Theory]
    [InlineData("/api/v1/me/portal/profile")]
    [InlineData("/api/v1/me/portal/agenda")]
    [InlineData("/api/v1/me/portal/requests")]
    [InlineData("/api/v1/portal/requests")]
    [InlineData("/api/v1/bar/tabs/customers?search=cliente") ]
    [InlineData("/api/v1/portal/candidates")]
    [InlineData("/api/v1/portal/options")]
    public async Task Private_areas_require_individual_login(string path)
    { await using var f = new LongBeachWebApplicationFactory(); using var c = f.CreateClient(); Assert.Equal(HttpStatusCode.Unauthorized, (await c.GetAsync(path)).StatusCode); }
    [Theory]
    [InlineData("/api/v1/bar/tabs/customers?search=cliente") ]
    [InlineData("/api/v1/portal/candidates")]
    [InlineData("/api/v1/portal/options")]
    [InlineData("/api/v1/portal/requests")]
    public async Task Student_cannot_enter_financial_management(string path)
    {
        await using var f = new LongBeachWebApplicationFactory(); using var c = f.CreateClient(); c.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", Token()); Assert.Equal(HttpStatusCode.Forbidden, (await c.GetAsync(path)).StatusCode);
    }
    private static string Token() => ProfileAuthorizationTests.Token(Guid.NewGuid(), ["Student"]);
}
