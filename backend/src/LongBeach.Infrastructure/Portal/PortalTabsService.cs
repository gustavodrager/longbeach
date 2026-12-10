using LongBeach.Application.Bar;
using LongBeach.Application.Portal;
using LongBeach.Contracts.Portal;
using LongBeach.Domain.Bar;
using LongBeach.Domain.Billing;
using LongBeach.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace LongBeach.Infrastructure.Portal;

/// <summary>
/// Comandas abertas do cliente. O vínculo do responsável continua em billing_accounts (ADR-029, decisão 1);
/// os totais vêm do próprio Bar, sem passar pela cobrança online.
/// </summary>
public sealed class PortalTabsService(LongBeachDbContext db, IBarTabs tabs) : IPortalTabs
{
    public async Task<IReadOnlyList<PortalBarTab>> Open(Guid user, CancellationToken ct)
    {
        var links = await (from account in db.Set<BillingAccount>().AsNoTracking()
                           join tab in db.Set<BarTab>().AsNoTracking() on account.SourceId equals tab.Id
                           where account.UserId == user && account.Kind == "Bar" && tab.State == "Open"
                           orderby tab.CreatedAtUtc descending
                           select new { AccountId = account.Id, TabId = tab.Id }).ToListAsync(ct);
        var result = new List<PortalBarTab>(links.Count);
        foreach (var link in links)
        {
            var tab = await tabs.Get(link.TabId, false, ct);
            result.Add(new(link.AccountId, $"{(tab.Mode == "Immediate" ? "Venda" : "Comanda")} {tab.Number} · {tab.Name}",
                tab.Total, tab.Paid, tab.Pending, tab.Due, tab.Discount,
                tab.Items.Select(i => new PortalTabItem(i.Id, i.Name, i.Quantity, i.UnitPrice, i.Total, i.State)).ToArray()));
        }
        return result;
    }
}
