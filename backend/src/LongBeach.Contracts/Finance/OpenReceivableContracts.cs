namespace LongBeach.Contracts.Finance;

/// <summary>
/// Visão enxuta de um lançamento a receber em aberto para o balcão (ADR-029, D2). Não traz observações, anexos nem
/// qualquer dado de despesa. <see cref="Version"/> é a versão que o recebimento precisa devolver.
/// </summary>
public sealed record OpenReceivable(
    Guid Id, int Version, string Description, string Origin, string CustomerName, bool CustomerRegistered,
    decimal Amount, string DueDate, int DaysLate);

public sealed record OpenReceivablesPage(IReadOnlyList<OpenReceivable> Items, int Total, int Page, int PageSize);
