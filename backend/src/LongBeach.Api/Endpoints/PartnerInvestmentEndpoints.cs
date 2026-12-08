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
        return endpoints;
    }
}
