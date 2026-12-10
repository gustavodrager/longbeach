using LongBeach.Contracts.Finance;

namespace LongBeach.Application.Finance;

public interface IOpenReceivables
{
    /// <summary>Lançamentos a receber pendentes, do mais atrasado ao mais distante, com busca por cliente ou descrição.</summary>
    Task<OpenReceivablesPage> List(string? search, int page, int pageSize, CancellationToken ct);
}
