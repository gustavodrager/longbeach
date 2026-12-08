namespace LongBeach.Contracts.Finance;

public sealed record PartnerInvestmentInput(string Description, decimal Amount, DateOnly InvestedDate, Guid PartnerId,
    string Category = "Outros", string? Notes = null);
public sealed record PartnerInvestmentCancelInput(int Version, string Reason);
public sealed record PartnerInvestmentConvertInput(int Version);
public sealed record PartnerRecordUpdateInput(int Version, string Description, decimal Amount, DateOnly Date, Guid PartnerId,
    string Category = "Outros", string? Notes = null);
public sealed record PartnerRecordChange(string Field, string? Before, string? After);
public sealed record PartnerRecordHistoryEntry(DateTimeOffset At, string Actor, string Action, PartnerRecordChange[] Changes);
public sealed record PartnerInvestmentRow(Guid Id, string Description, decimal Amount, DateOnly InvestedDate, Guid PartnerId,
    string PartnerName, string Category, string? Notes, string Status, string? CancellationReason, Guid? SourceExpenseId, int Version);
public sealed record PartnerInvestmentOverview(PartnerInvestmentRow[] Investments, ExpenseRow[] Reimbursements, ExpensePartner[] Partners);
