using LongBeach.Application.Finance;
using LongBeach.Contracts.Finance;
using LongBeach.Domain.Identity;

namespace LongBeach.Api.Endpoints;

/// <summary>
/// Recebimento manual de lançamentos Receber (ADR-029, T1 e D2). Histórico exige finance:read; estornar exige finance:write.
/// Listar o que está em aberto e registrar o recebimento valem também para o atendente com o menu e a ação próprios
/// (<see cref="FinanceClaims.CanReceive"/>), que nunca recebe finance:read.
/// </summary>
public static class ReceivableEndpoints
{
    public const string ReceivePolicy = "finance-receive";

    public static IEndpointRouteBuilder MapReceivableEndpoints(this IEndpointRouteBuilder endpoints)
    {
        var group = endpoints.MapGroup("/api/v1/receivables").WithTags("Receivables").RequireAuthorization();
        group.MapGet("/open", (string? search, int? page, int? pageSize, IOpenReceivables service, CancellationToken ct) => service.List(search, page ?? 1, pageSize ?? 20, ct))
            .RequireAuthorization(ReceivePolicy);
        group.MapPost("/{entryId:guid}/receipts", (Guid entryId, EntryReceiptInput input, IEntryReceipts service, CancellationToken ct) => service.Receive(entryId, input, ct))
            .RequireAuthorization(ReceivePolicy);
        group.MapGet("/{entryId:guid}/receipts", (Guid entryId, IEntryReceipts service, CancellationToken ct) => service.History(entryId, ct))
            .RequireAuthorization(SystemPermissions.FinanceRead);
        group.MapPost("/{entryId:guid}/receipts/{receiptId:guid}/reversal", (Guid entryId, Guid receiptId, EntryReceiptReversalInput input, IEntryReceipts service, CancellationToken ct) => service.Reverse(entryId, receiptId, input, ct))
            .RequireAuthorization(SystemPermissions.FinanceRead).RequireAuthorization(SystemPermissions.FinanceWrite);
        return endpoints;
    }
}
