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

    private static (string, string)[] Attendant(bool permission = true, bool managed = true, bool menu = true, bool action = true)
    {
        var claims = new List<(string, string)>();
        if (permission) claims.Add(("permission", "finance:receive"));
        if (managed) claims.Add(("staff_managed", "true"));
        if (menu) claims.Add(("staff_menu", "receivables"));
        if (action) claims.Add(("staff_action", "receivables.operate"));
        return [.. claims];
    }

    [Fact]
    public void The_attendant_receives_only_with_permission_menu_and_action_and_never_gains_finance_read()
    {
        Assert.True(FinanceClaims.CanReceive(User(Attendant())));
        Assert.False(FinanceClaims.CanReceive(User(Attendant(permission: false))));
        Assert.False(FinanceClaims.CanReceive(User(Attendant(menu: false))));
        Assert.False(FinanceClaims.CanReceive(User(Attendant(action: false))));
        // Um perfil Operações sem tipo de acesso gerenciado não passa só com a permissão.
        Assert.False(FinanceClaims.CanReceive(User(Attendant(managed: false))));
        Assert.False(FinanceClaims.Allows(User(Attendant()), write: false));
        Assert.False(FinanceClaims.Allows(User(Attendant()), write: true));
    }

    [Fact]
    public void Finance_writers_can_receive_and_read_only_finance_cannot()
    {
        Assert.True(FinanceClaims.CanReceive(User(("permission", "finance:read"), ("permission", "finance:write"))));
        Assert.False(FinanceClaims.CanReceive(User(("permission", "finance:read"))));
        Assert.False(FinanceClaims.CanReceive(User(("permission", "finance:write"))));
        Assert.False(FinanceClaims.CanReceive(User(("permission", "finance:read"), ("permission", "finance:write"), ("staff_managed", "true"))));
    }
}
