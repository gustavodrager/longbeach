using System.Text.Json;
using LongBeach.Application.Operations;
using LongBeach.Application.Public;
using LongBeach.Contracts.Public;
using LongBeach.Domain.Bar;
using LongBeach.Domain.Operations;
using LongBeach.Infrastructure.Operations;
using LongBeach.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace LongBeach.Infrastructure.Public;

/// <summary>Leitura anônima do site da arena. Só lê; toda redução de dados acontece em <see cref="PublicSiteProjection"/>.</summary>
public sealed class PublicSiteService(LongBeachDbContext db, TimeProvider clock) : IPublicSite
{
    public async Task<PublicAgendaResponse> Agenda(int days, CancellationToken ct)
    {
        var now = clock.GetUtcNow();
        var count = Math.Clamp(days, 1, PublicSiteProjection.MaximumAgendaDays);
        var today = ArenaClock.Today(now);
        var records = await CourtScheduleRecords.Load(db, today, today.AddDays(count - 1), ct);
        var groups = await db.OperationalRecords.AsNoTracking().Where(row => row.Kind == "rentalGroups" || row.Kind == "rentalMonths").ToListAsync(ct);
        return PublicSiteProjection.Agenda(now, count, Group(records.Concat(groups)));
    }

    public async Task<PublicClassesResponse> Classes(CancellationToken ct)
    {
        var records = await db.OperationalRecords.AsNoTracking()
            .Where(row => row.Kind == "courts" || row.Kind == "classes" || row.Kind == "enrollments").ToListAsync(ct);
        return PublicSiteProjection.Classes(clock.GetUtcNow(), Group(records));
    }

    public async Task<PublicMenuResponse> Menu(CancellationToken ct)
    {
        var categories = await db.Set<BarProductCategory>().AsNoTracking().ToDictionaryAsync(c => c.Id, c => c.Name, ct);
        var products = await db.Set<BarProduct>().AsNoTracking().Where(p => p.Active && p.AvailableForSale && p.SalePrice > 0).ToListAsync(ct);
        var groups = products.GroupBy(p => categories.GetValueOrDefault(p.CategoryId) ?? "Outros")
            .Select(g => new PublicMenuCategory(g.Key, g.OrderBy(p => p.DisplayOrder).ThenBy(p => p.Name, StringComparer.CurrentCultureIgnoreCase)
                .Select(p => new PublicMenuItem(p.Name, p.SalePrice, p.SaleUnit)).ToArray()))
            .OrderBy(g => g.Name, StringComparer.CurrentCultureIgnoreCase).ToArray();
        return new(clock.GetUtcNow(), groups);
    }

    private static Dictionary<string, JsonElement[]> Group(IEnumerable<OperationalRecord> records) => records
        .GroupBy(row => row.Kind).ToDictionary(g => g.Key, g => g.Select(row => { using var document = JsonDocument.Parse(row.Payload); return document.RootElement.Clone(); }).ToArray());
}
