using LongBeach.Application.Finance;
using LongBeach.Contracts.Finance;

namespace LongBeach.Api.Endpoints;

public static class PartnerInvestmentEndpoints
{
    public static IEndpointRouteBuilder MapPartnerInvestmentEndpoints(this IEndpointRouteBuilder endpoints)
    {
        var group = endpoints.MapGroup("/api/v1/partner-investments").WithTags("Investimentos dos sócios").RequireAuthorization(StaffAccessEndpoints.OwnerPolicy);
        group.MapGet("/", (IPartnerInvestments service, CancellationToken ct) => service.Overview(ct));
        group.MapPut("/{id:guid}", (Guid id, PartnerInvestmentInput input, IPartnerInvestments service, CancellationToken ct) => service.Create(id, input, ct));
        group.MapPost("/{id:guid}/cancel", (Guid id, PartnerInvestmentCancelInput input, IPartnerInvestments service, CancellationToken ct) => service.Cancel(id, input, ct));
        group.MapPost("/from-expense/{expenseId:guid}", (Guid expenseId, PartnerInvestmentConvertInput input, IPartnerInvestments service, CancellationToken ct) => service.ConvertExpense(expenseId, input, ct));
        group.MapPost("/{id:guid}/update", (Guid id, PartnerRecordUpdateInput input, IPartnerInvestments service, CancellationToken ct) => service.Update(id, input, ct));
        group.MapPost("/{id:guid}/to-reimbursement", (Guid id, PartnerInvestmentConvertInput input, IPartnerInvestments service, CancellationToken ct) => service.ToReimbursement(id, input, ct));
        group.MapPost("/reimbursements/{expenseId:guid}/update", (Guid expenseId, PartnerRecordUpdateInput input, IPartnerInvestments service, CancellationToken ct) => service.UpdateReimbursement(expenseId, input, ct));
        group.MapPost("/reimbursements/{expenseId:guid}/cancel", (Guid expenseId, PartnerInvestmentCancelInput input, IPartnerInvestments service, CancellationToken ct) => service.CancelReimbursement(expenseId, input, ct));
        group.MapGet("/{id:guid}/history", (Guid id, IPartnerInvestments service, CancellationToken ct) => service.History(id, ct));
        return endpoints;
    }
}
