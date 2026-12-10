using System.Net;
using System.Text.Json;
using LongBeach.Application.Abstractions;
using LongBeach.Domain.Bar;
using LongBeach.Domain.Billing;
using LongBeach.Domain.Identity;
using LongBeach.Domain.Inventory;
using LongBeach.Domain.Operations;
using LongBeach.Infrastructure.Auditing;
using LongBeach.Infrastructure.Bar;
using LongBeach.Infrastructure.Persistence;
using LongBeach.Infrastructure.Portal;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;

namespace LongBeach.IntegrationTests;

public sealed class PortalChargesPostgresTests
{
    private sealed class Clock : TimeProvider { public override DateTimeOffset GetUtcNow() => new(2026, 10, 6, 12, 0, 0, TimeSpan.Zero); }
    private static readonly Clock Time = new();
    private static LongBeachDbContext Database() => new(new DbContextOptionsBuilder<LongBeachDbContext>()
        .UseNpgsql(Environment.GetEnvironmentVariable("LONG_BEACH_TEST_DATABASE_URL"))
        .AddInterceptors(new AuditSaveChangesInterceptor(new NullAuditContext(), Time)).Options, Time);
    private static ClientPortalService Service(LongBeachDbContext db) => new(db, Time, new ConfigurationBuilder().Build());
    private static OperationalRecord Row(Guid id, string kind, object payload) => new(id, kind, "Teste " + id, JsonSerializer.Serialize(payload));
    private static User Person() => User.Create("Cliente teste", "cobranca-" + Guid.NewGuid() + "@example.invalid", "hash");

    private static OperationalRecord Entry(Guid id, string sourceKind, Guid sourceId, decimal amount, string dueDate,
        string status = "Pendente", string paidDate = "", string direction = "Receber") =>
        Row(id, "financeEntries", new { id, direction, amount, dueDate, status, paidDate, sourceKind, sourceId, month = "2026-10", notes = "Anotação interna" });

    [PostgresFact]
    public async Task Client_sees_only_the_charges_of_records_linked_to_them()
    {
        await using var db = Database(); await db.Database.MigrateAsync();
        var user = Person(); var other = Person(); var stranger = Person();
        var student = Guid.NewGuid(); var enrollment = Guid.NewGuid(); var reservation = Guid.NewGuid();
        var group = Guid.NewGuid(); var month = Guid.NewGuid();
        var otherStudent = Guid.NewGuid(); var otherEnrollment = Guid.NewGuid();
        var overdue = Guid.NewGuid(); var upcoming = Guid.NewGuid(); var paid = Guid.NewGuid(); var cancelled = Guid.NewGuid(); var theirs = Guid.NewGuid();
        db.AddRange(user, other, stranger,
            Row(student, "students", new { id = student, name = "Aluno próprio" }),
            Row(enrollment, "enrollments", new { id = enrollment, studentId = student }),
            Row(reservation, "reservations", new { id = reservation, activityKind = "SingleLesson" }),
            Row(group, "rentalGroups", new { id = group }),
            Row(month, "rentalMonths", new { id = month, rentalGroupId = group }),
            Row(otherStudent, "students", new { id = otherStudent, name = "Aluno alheio" }),
            Row(otherEnrollment, "enrollments", new { id = otherEnrollment, studentId = otherStudent }),
            Entry(overdue, "enrollments", enrollment, 200m, "2026-10-01"),
            Entry(upcoming, "reservations", reservation, 80m, "2026-10-20"),
            Entry(paid, "rentalMonths", month, 500m, "2026-10-05", "Pago", "2026-10-02"),
            Entry(cancelled, "rentalMonths", month, 500m, "2026-09-05", "Cancelado"),
            Entry(theirs, "enrollments", otherEnrollment, 150m, "2026-10-10"),
            // Nada disto pode aparecer: sem origem, a pagar e origem de outro tipo.
            Entry(Guid.NewGuid(), "", Guid.Empty, 10m, "2026-10-10"),
            Entry(Guid.NewGuid(), "reservations", reservation, 20m, "2026-10-10", direction: "Pagar"),
            Entry(Guid.NewGuid(), "reservations", student, 30m, "2026-10-10"));
        await db.SaveChangesAsync();
        var service = Service(db);
        await service.Link(new(user.Id, "students", student), default);
        await service.Link(new(user.Id, "reservations", reservation), default);
        await service.Link(new(user.Id, "rentalGroups", group), default);
        await service.Link(new(other.Id, "students", otherStudent), default);

        var charges = await service.Charges(user.Id, default);

        Assert.Equal(new[] { overdue, upcoming, paid, cancelled }, charges.Select(c => c.Id));
        Assert.Equal(new[] { true, false, false, false }, charges.Select(c => c.Overdue));
        Assert.Equal(new[] { "Matrícula", "Aula avulsa", "Mensalista", "Mensalista" }, charges.Select(c => c.Source));
        Assert.Equal("2026-10-02", charges[2].PaidDate);
        Assert.DoesNotContain("Anotação interna", JsonSerializer.Serialize(charges));
        Assert.Equal(theirs, Assert.Single(await service.Charges(other.Id, default)).Id);
        Assert.Empty(await service.Charges(stranger.Id, default));
    }

    [PostgresFact]
    public async Task Client_sees_only_their_own_open_tabs()
    {
        await using var db = Database(); await db.Database.MigrateAsync();
        var user = Person(); var other = Person();
        var location = new StockLocation("Portal " + Guid.NewGuid().ToString("N"));
        db.AddRange(user, other, location);
        await db.SaveChangesAsync();
        var mine = new BarTab(location.Id, user.Id, "Mesa própria", "Tab");
        var theirs = new BarTab(location.Id, other.Id, "Mesa alheia", "Tab");
        db.AddRange(mine, theirs);
        await db.SaveChangesAsync();
        var account = new BillingAccount("Bar", mine.Id, user.Id, null, user.Id);
        db.AddRange(account, new BillingAccount("Bar", theirs.Id, other.Id, null, other.Id));
        await db.SaveChangesAsync();
        var service = new PortalTabsService(db, new BarTabsService(db, null!, Time, new ConfigurationBuilder().Build()));

        var tab = Assert.Single(await service.Open(user.Id, default));

        Assert.Equal(account.Id, tab.Id);
        Assert.Contains("Mesa própria", tab.Title);
        Assert.Equal(0m, tab.Due);
    }

    [Theory]
    [InlineData("/api/v1/me/portal/charges")]
    [InlineData("/api/v1/me/portal/bar")]
    public async Task Client_area_requires_individual_login(string path)
    {
        await using var factory = new LongBeachWebApplicationFactory();
        using var client = factory.CreateClient();
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync(path)).StatusCode);
    }
}
