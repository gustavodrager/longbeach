using System.Net;
using System.Net.Http.Json;
using LongBeach.Contracts.Customers;

namespace LongBeach.IntegrationTests;

public sealed class CustomerLeadsAuthorizationTests
{
    [Theory]
    [InlineData(null)]
    [InlineData("Operations")]
    [InlineData("Teacher")]
    [InlineData("Student")]
    public async Task Only_management_with_customer_write_can_import_leads(string? role)
    {
        await using var factory = new LongBeachWebApplicationFactory(); using var client = factory.CreateClient();
        if (role is not null) client.DefaultRequestHeaders.Authorization = new("Bearer", ProfileAuthorizationTests.Token(Guid.NewGuid(), [role]));
        var input = new ImportLeadsInput(Guid.NewGuid(), true, "Teste", [new("T-1", "Pessoa de teste")]);
        var response = await client.PostAsJsonAsync("/api/v1/customers/leads/import", input);
        Assert.Equal(role is null ? HttpStatusCode.Unauthorized : HttpStatusCode.Forbidden, response.StatusCode);
    }
}
