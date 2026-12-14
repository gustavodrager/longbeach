namespace LongBeach.Contracts.Bar;

public sealed record BarTeamStockRow(Guid ProductId, string Name, string Detail);
/// <summary>What the Bar team needs to run the shift. Quantities only: no money value belongs here.</summary>
public sealed record BarTeamSummary(int OpenTabs, int OpenedToday, int ItemsToAccept, int ItemsToDeliver,
    int? LowStock, BarTeamStockRow[] Stock, int ShoppingOpen, int ShoppingUrgent, bool CashOpen);
