using System.Security.Claims;
using LongBeach.Api.Endpoints;

namespace LongBeach.IntegrationTests;

public sealed class FinanceClaimsTests
{
    private static ClaimsPrincipal User(params (string Type, string Value)[] claims) =>
        new(new ClaimsIdentity(claims.Select(c => new Claim(c.Type, c.Value)), "teste"));

    [Fact]
    public void Direct_finance_permissions_allow_read_and_write()
    {
        var user = User(("permission", "finance:read"), ("permission", "finance:write"));
        Assert.True(FinanceClaims.Allows(user, write: false));
        Assert.True(FinanceClaims.Allows(user, write: true));
    }

    [Fact]
    public void Read_permission_alone_never_allows_write()
    {
        var user = User(("permission", "finance:read"));
        Assert.True(FinanceClaims.Allows(user, write: false));
        Assert.False(FinanceClaims.Allows(user, write: true));
    }

    [Fact]
    public void Attendant_without_finance_permissions_cannot_read_or_write()
    {
        var user = User(("permission", "students:write"), ("permission", "projects:write"));
        Assert.False(FinanceClaims.Allows(user, write: false));
        Assert.False(FinanceClaims.Allows(user, write: true));
    }

    [Fact]
    public void Managed_staff_needs_the_finance_menu_and_the_operate_action_to_write()
    {
        var permissions = new[] { ("permission", "finance:read"), ("permission", "finance:write"), ("staff_managed", "true") };
        Assert.False(FinanceClaims.Allows(User(permissions), write: false));
        var withMenu = permissions.Append(("staff_menu", "finance")).ToArray();
        Assert.True(FinanceClaims.Allows(User(withMenu), write: false));
        Assert.False(FinanceClaims.Allows(User(withMenu), write: true));
        var withAction = withMenu.Append(("staff_action", "finance.operate")).ToArray();
        Assert.True(FinanceClaims.Allows(User(withAction), write: true));
    }
}
