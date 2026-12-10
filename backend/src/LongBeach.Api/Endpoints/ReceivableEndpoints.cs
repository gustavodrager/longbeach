using LongBeach.Application.Finance;
using LongBeach.Contracts.Finance;
using LongBeach.Domain.Identity;

namespace LongBeach.Api.Endpoints;

/// <summary>Recebimento manual de lançamentos Receber (ADR-029, T1). Leitura exige finance:read; registrar e estornar exigem finance:write.</summary>
public static class ReceivableEndpoints
{
    public static IEndpointRouteBuilder MapReceivableEndpoints(this IEndpointRouteBuilder endpoints)
    {
        var group = endpoints.MapGroup("/api/v1/receivables").WithTags("Receivables").RequireAuthorization().RequireAuthorization(SystemPermissions.FinanceRead);
        group.MapGet("/{entryId:guid}/receipts", (Guid entryId, IEntryReceipts service, CancellationToken ct) => service.History(entryId, ct));
        group.MapPost("/{entryId:guid}/receipts", (Guid entryId, EntryReceiptInput input, IEntryReceipts service, CancellationToken ct) => service.Receive(entryId, input, ct))
            .RequireAuthorization(SystemPermissions.FinanceWrite);
        group.MapPost("/{entryId:guid}/receipts/{receiptId:guid}/reversal", (Guid entryId, Guid receiptId, EntryReceiptReversalInput input, IEntryReceipts service, CancellationToken ct) => service.Reverse(entryId, receiptId, input, ct))
            .RequireAuthorization(SystemPermissions.FinanceWrite);
        return endpoints;
    }
}
