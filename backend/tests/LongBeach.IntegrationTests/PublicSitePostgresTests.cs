using System.Net;
using System.Text.Json;
using LongBeach.Application.Operations;
using LongBeach.Domain.Bar;
using LongBeach.Domain.Operations;
using LongBeach.Infrastructure.Persistence;
using Microsoft.Extensions.DependencyInjection;
using static LongBeach.IntegrationTests.OperationalPostgresTests;

namespace LongBeach.IntegrationTests;

public sealed class PublicSitePostgresTests
{
    [PostgresFact]
    public async Task Anonymous_visitor_reads_real_schedule_classes_and_menu_without_any_private_data()
    {
        await using var factory = Factory();
        await Migrate(factory);
        await using var scope = factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<LongBeachDbContext>();
        var tomorrow = ArenaClock.Today(TimeProvider.System).AddDays(1);
        var courtId = Guid.NewGuid(); var classId = Guid.NewGuid();
        OperationalRecord Row(Guid id, string kind, object payload) => new(id, kind, "Public site fixture", JsonSerializer.Serialize(payload));
        var rows = new[]
        {
            Row(courtId, "courts", new { id = courtId, name = "Quadra Teste Pública", sport = "Futevôlei", status = "Disponível", openingTime = "08:00", closingTime = "22:00", scheduleConfirmed = true }),
            Row(Guid.NewGuid(), "reservations", new { id = Guid.NewGuid(), courtId, date = tomorrow.ToString("yyyy-MM-dd"), startTime = "10:00", endTime = "11:00", status = "Confirmada", customerName = "Cliente Sigiloso", phone = "11 98888-7777", amount = 77m }),
            Row(classId, "classes", new { id = classId, name = "Turma Nome Interno", sport = "Futevôlei", courtId, weekDay = (int)tomorrow.DayOfWeek, startTime = "19:00", endTime = "20:00", status = "Ativa", studentLimit = 4 }),
            Row(Guid.NewGuid(), "enrollments", new { id = Guid.NewGuid(), classId, studentId = Guid.NewGuid(), status = "Ativa" })
        };
        var category = new BarProductCategory("Categoria Teste Pública");
        var shown = new BarProduct("PUB-1", "Produto Público Teste", "Pub", category.Id, "un", "un", 1, 12.5m, 3m, 0, true, false, 1);
        var hidden = new BarProduct("PUB-2", "Produto Oculto Teste", "Oc", category.Id, "un", "un", 1, 9m, 3m, 0, true, false, 2);
        hidden.SetSaleAvailability(false);
        db.AddRange(rows); db.AddRange(category, shown, hidden); await db.SaveChangesAsync();
        try
        {
            using var client = factory.CreateClient();
            var agendaResponse = await client.GetAsync("/api/v1/public/agenda?days=3");
            Assert.Equal(HttpStatusCode.OK, agendaResponse.StatusCode);
            var agendaText = await agendaResponse.Content.ReadAsStringAsync();
            var court = (await Read(await client.GetAsync("/api/v1/public/agenda?days=3"))).GetProperty("days")[1].GetProperty("courts").EnumerateArray()
                .Single(item => item.GetProperty("name").GetString() == "Quadra Teste Pública");
            var segments = court.GetProperty("segments").EnumerateArray().Select(s => (s.GetProperty("start").GetString(), s.GetProperty("end").GetString(), s.GetProperty("state").GetString())).ToArray();
            Assert.Contains(("10:00", "11:00", "reserved"), segments);
            Assert.Contains(("19:00", "20:00", "class"), segments);
            foreach (var secret in new[] { "Sigiloso", "98888", "77", "Nome Interno", courtId.ToString(), classId.ToString() }) Assert.DoesNotContain(secret, agendaText);

            var classesText = await (await client.GetAsync("/api/v1/public/classes")).Content.ReadAsStringAsync();
            Assert.DoesNotContain("Nome Interno", classesText); Assert.DoesNotContain(classId.ToString(), classesText);
            var lesson = (await Read(await client.GetAsync("/api/v1/public/classes"))).GetProperty("classes").EnumerateArray()
                .Single(item => item.GetProperty("court").GetString() == "Quadra Teste Pública");
            Assert.Equal(3, lesson.GetProperty("openSpots").GetInt32());

            var menuText = await (await client.GetAsync("/api/v1/public/bar-menu")).Content.ReadAsStringAsync();
            Assert.Contains("Produto Público Teste", menuText); Assert.Contains("12.5", menuText);
            Assert.DoesNotContain("Produto Oculto Teste", menuText); Assert.DoesNotContain("PUB-1", menuText);
            Assert.DoesNotContain(shown.Id.ToString(), menuText);
        }
        finally { db.RemoveRange(rows); db.RemoveRange(shown, hidden, category); await db.SaveChangesAsync(); }
    }
}
