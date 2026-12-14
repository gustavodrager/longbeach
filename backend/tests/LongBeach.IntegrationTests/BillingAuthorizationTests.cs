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
    [InlineData("/api/v1/bar/tabs/customers?search=cliente") ]
    public async Task Private_areas_require_individual_login(string path)
    { await using var f = new LongBeachWebApplicationFactory(); using var c = f.CreateClient(); Assert.Equal(HttpStatusCode.Unauthorized, (await c.GetAsync(path)).StatusCode); }
    [Theory]
    [InlineData("/api/v1/bar/tabs/customers?search=cliente") ]
    public async Task Student_cannot_enter_financial_management(string path)
    {
        await using var f = new LongBeachWebApplicationFactory(); using var c = f.CreateClient(); c.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", Token()); Assert.Equal(HttpStatusCode.Forbidden, (await c.GetAsync(path)).StatusCode);
    }
    private static string Token() => ProfileAuthorizationTests.Token(Guid.NewGuid(), ["Student"]);
}
