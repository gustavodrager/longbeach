using LongBeach.Contracts.Finance;

namespace LongBeach.Application.Finance;

public interface IPartnerInvestments
{
    Task<PartnerInvestmentOverview> Overview(CancellationToken ct);
    Task<PartnerInvestmentRow> Create(Guid id, PartnerInvestmentInput input, CancellationToken ct);
    Task<PartnerInvestmentRow> Cancel(Guid id, PartnerInvestmentCancelInput input, CancellationToken ct);
    Task<PartnerInvestmentRow> ConvertExpense(Guid expenseId, PartnerInvestmentConvertInput input, CancellationToken ct);
}

// Capital put in by a partner. It is a private record of its own, never a financeEntries payable,
// so it cannot become a debt, an expense of the month or a payment.
public static class PartnerInvestmentRules
{
    public const string RecordKind = "partnerInvestments";
    public const string ConvertedReason = "Passou para investimento do sócio";
    public static PartnerInvestmentInput Normalize(PartnerInvestmentInput input, DateOnly today)
    {
        ExpenseRules.Money(input.Amount);
        if (input.InvestedDate == default || input.InvestedDate > today) throw new ExpenseRuleException("A data do investimento deve ser até hoje.");
        if (input.PartnerId == Guid.Empty) throw new ExpenseRuleException("Escolha o sócio que investiu.");
        return input with
        {
            Description = ExpenseRules.Required(input.Description, 240, "a descrição"),
            Category = string.IsNullOrWhiteSpace(input.Category) ? "Outros" : ExpenseRules.Required(input.Category, 80, "a categoria"),
            Notes = ExpenseRules.Optional(input.Notes, 2000, "as observações")
        };
    }
    public static void Convertible(ExpenseMetadata? metadata, string state)
    {
        if (metadata is not { PaidBy: "Partner", PartnerId: not null } || state != "Pendente" || metadata.PaidAmount > 0m)
            throw new ExpenseRuleException("Só uma compra paga por sócio e ainda sem devolução pode virar investimento.", true);
        if (metadata.PurchaseId is not null)
            throw new ExpenseRuleException("Esta compra do Bar já está vinculada ao financeiro e continua como valor a devolver.", true);
    }
}
