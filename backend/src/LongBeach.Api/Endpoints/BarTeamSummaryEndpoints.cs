using LongBeach.Application.Bar;
using LongBeach.Application.Operations;
using LongBeach.Contracts.Bar;
using LongBeach.Domain.Bar;
using LongBeach.Domain.Identity;

namespace LongBeach.Api.Endpoints;

public static class BarTeamSummaryEndpoints
{
    public static IEndpointRouteBuilder MapBarTeamSummaryEndpoints(this IEndpointRouteBuilder endpoints)
    {
        endpoints.MapGet("/api/v1/bar/team-summary", async (IBarTabs tabs, IBarShoppingList shopping, IBarCash cash, TimeProvider time, CancellationToken ct) =>
        {
            // The same definitions as the owner's reports, reduced to quantities.
            var open = await tabs.Report("open-tabs", null, null, 1, 100, ct);
            var requests = (int)(await tabs.Report("requests", null, null, 1, 1, ct)).Value;
            var orders = (int)(await tabs.Report("orders", null, null, 1, 1, ct)).Value;
            var today = ArenaClock.Today(time);
            int? lowStock = null; BarTeamStockRow[] stock = [];
            try
            {
                var low = await tabs.Report("low-stock-bar", null, null, 1, 100, ct);
                lowStock = (int)low.Value;
                stock = low.Rows.Items.Select(row => new BarTeamStockRow(row.Id, row.Label, row.Detail)).ToArray();
            }
            catch (BarRuleException) { /* Without a single Bar stock the other tiles still work. */ }
            var list = await shopping.Get(ct);
            return Results.Ok(new BarTeamSummary((int)open.Value, open.Rows.Items.Count(row => ArenaClock.Today(row.Date) == today),
                requests, orders - requests, lowStock, stock, list.Open.Count, list.Open.Count(item => item.Urgent), await cash.Current(ct) is not null));
        }).WithTags("Bar · Resumo da equipe").RequireAuthorization(SystemPermissions.BarSalesRead);
        return endpoints;
    }
}
