using LongBeach.Application.Finance;
using LongBeach.Contracts.Finance;

namespace LongBeach.UnitTests;

public sealed class PartnerInvestmentRulesTests
{
    private static readonly DateOnly Today = new(2026, 12, 8);
    private static PartnerInvestmentInput Input() => new(" Aporte fictício ", 500m, Today, Guid.NewGuid());
    private static ExpenseMetadata Metadata() => new(1, "Expense", "Material", "", Today, null, "Partner", Guid.NewGuid(), "Sócio fictício",
        null, null, null, null, null, null, null, 0m, "hash");

    [Fact]
    public void Investment_requires_positive_amount_past_date_and_partner()
    {
        Assert.Equal("Aporte fictício", PartnerInvestmentRules.Normalize(Input(), Today).Description);
        Assert.Throws<ExpenseRuleException>(() => PartnerInvestmentRules.Normalize(Input() with { Amount = 0m }, Today));
        Assert.Throws<ExpenseRuleException>(() => PartnerInvestmentRules.Normalize(Input() with { InvestedDate = Today.AddDays(1) }, Today));
        Assert.Throws<ExpenseRuleException>(() => PartnerInvestmentRules.Normalize(Input() with { PartnerId = Guid.Empty }, Today));
    }

    [Fact]
    public void Only_an_unpaid_partner_purchase_without_bar_link_becomes_investment()
    {
        PartnerInvestmentRules.Convertible(Metadata(), "Pendente");
        Assert.Throws<ExpenseRuleException>(() => PartnerInvestmentRules.Convertible(null, "Pendente"));
        Assert.Throws<ExpenseRuleException>(() => PartnerInvestmentRules.Convertible(Metadata() with { PaidBy = "Company" }, "Pendente"));
        Assert.Throws<ExpenseRuleException>(() => PartnerInvestmentRules.Convertible(Metadata() with { PaidAmount = 1m }, "Pendente"));
        Assert.Throws<ExpenseRuleException>(() => PartnerInvestmentRules.Convertible(Metadata() with { PurchaseId = Guid.NewGuid() }, "Pendente"));
        Assert.Throws<ExpenseRuleException>(() => PartnerInvestmentRules.Convertible(Metadata(), "Cancelado"));
    }

    [Fact]
    public void A_partner_debt_is_correctable_only_before_any_return_and_a_bar_purchase_keeps_its_values()
    {
        PartnerInvestmentRules.Correctable(Metadata() with { PurchaseId = Guid.NewGuid() }, "Pendente");
        PartnerInvestmentRules.Cancelable(Metadata(), "Pendente");
        Assert.Throws<ExpenseRuleException>(() => PartnerInvestmentRules.Cancelable(Metadata() with { PurchaseId = Guid.NewGuid() }, "Pendente"));
        Assert.Throws<ExpenseRuleException>(() => PartnerInvestmentRules.Cancelable(Metadata() with { PaidAmount = 1m }, "Pendente"));
        Assert.Throws<ExpenseRuleException>(() => PartnerInvestmentRules.Correctable(null, "Pendente"));
        Assert.Throws<ExpenseRuleException>(() => PartnerInvestmentRules.Correctable(Metadata() with { PaidBy = "Pending" }, "Pendente"));
        Assert.Throws<ExpenseRuleException>(() => PartnerInvestmentRules.Correctable(Metadata() with { PaidAmount = 1m }, "Pendente"));
        Assert.Throws<ExpenseRuleException>(() => PartnerInvestmentRules.Correctable(Metadata(), "Cancelado"));

        var bar = Metadata() with { PurchaseId = Guid.NewGuid() };
        var same = new PartnerInvestmentInput("Compra · Fornecedor", 50m, Today, Guid.NewGuid(), "Outra categoria", "Nota");
        PartnerInvestmentRules.KeepsPurchase(bar, "Compra · Fornecedor", 50m, same);
        Assert.Throws<ExpenseRuleException>(() => PartnerInvestmentRules.KeepsPurchase(bar, "Compra · Fornecedor", 50m, same with { Amount = 49m }));
        Assert.Throws<ExpenseRuleException>(() => PartnerInvestmentRules.KeepsPurchase(bar, "Compra · Fornecedor", 50m, same with { Description = "Outra" }));
        Assert.Throws<ExpenseRuleException>(() => PartnerInvestmentRules.KeepsPurchase(bar, "Compra · Fornecedor", 50m, same with { InvestedDate = Today.AddDays(-1) }));
        PartnerInvestmentRules.KeepsPurchase(Metadata(), "Antes", 1m, same);
    }
}
