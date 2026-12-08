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
}
