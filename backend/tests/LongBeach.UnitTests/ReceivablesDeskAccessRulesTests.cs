using LongBeach.Application.Staff;
using LongBeach.Domain.Identity;

namespace LongBeach.UnitTests;

/// <summary>ADR-029, D2: o atendente registra recebimento sem ganhar leitura do financeiro.</summary>
public sealed class ReceivablesDeskAccessRulesTests
{
    private static StaffAccessType Attendant(string[] menus, string[] actions) => new(Guid.NewGuid(), "atendente", "Atendente", SystemRoles.Operations, menus, actions);

    [Fact]
    public void The_receive_action_grants_only_finance_receive()
    {
        var grants = StaffAccessCatalog.Permissions(Attendant(["receivables"], ["receivables.operate"]));
        Assert.Contains(SystemPermissions.FinanceReceive, grants);
        Assert.DoesNotContain(SystemPermissions.FinanceRead, grants);
        Assert.DoesNotContain(SystemPermissions.FinanceWrite, grants);
        Assert.DoesNotContain(SystemPermissions.BarFinanceRead, grants);
    }

    [Fact]
    public void The_menu_without_its_action_is_rejected_and_the_action_without_its_menu_too()
    {
        Assert.Throws<StaffAccessException>(() => StaffAccessCatalog.Validate("atendente", ["receivables"], []));
        Assert.Throws<StaffAccessException>(() => StaffAccessCatalog.Validate("atendente", ["customers"], ["receivables.operate"]));
        StaffAccessCatalog.Validate("atendente", ["receivables"], ["receivables.operate"]);
    }

    [Theory]
    [InlineData("bar")]
    [InlineData("professor")]
    public void Bar_and_teacher_types_never_receive_the_menu(string type) =>
        Assert.Throws<StaffAccessException>(() => StaffAccessCatalog.Validate(type, ["receivables"], ["receivables.operate"]));

    [Fact]
    public void The_menu_is_its_own_landing_page_only_with_the_action()
    {
        Assert.Equal("/atendimento/a-receber", StaffAccessCatalog.Home(["receivables"], ["receivables.operate"]));
        Assert.Equal("/conta", StaffAccessCatalog.Home(["receivables"], []));
    }

    [Fact]
    public void Operations_never_holds_finance_read_or_write_and_management_holds_everything()
    {
        var operations = ProfileAccess.Permissions([SystemRoles.Operations], SystemPermissions.All);
        Assert.Contains(SystemPermissions.FinanceReceive, operations);
        Assert.DoesNotContain(SystemPermissions.FinanceRead, operations);
        Assert.DoesNotContain(SystemPermissions.FinanceWrite, operations);
        Assert.Contains(SystemPermissions.FinanceReceive, ProfileAccess.Permissions([SystemRoles.Manager], []));
        foreach (var role in new[] { SystemRoles.Teacher, SystemRoles.Student })
            Assert.DoesNotContain(SystemPermissions.FinanceReceive, ProfileAccess.Permissions([role], SystemPermissions.All));
    }

    [Theory]
    [InlineData("atendente")]
    [InlineData("gestor")]
    public void The_seeded_types_stay_frozen_without_the_new_option_so_no_migration_is_needed(string type)
    {
        var seed = StaffAccessCatalog.SeedDefault(type);
        Assert.DoesNotContain("receivables", seed.Menus);
        Assert.DoesNotContain("receivables.operate", seed.Actions);
        Assert.Contains("receivables", StaffAccessCatalog.Default(type).Menus);
        Assert.Contains("receivables.operate", StaffAccessCatalog.Default(type).Actions);
        Assert.Equal(StaffAccessCatalog.Default(type).Id, seed.Id);
    }
}
