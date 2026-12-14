using System.Net;
using System.Net.Http.Headers;
using System.Text;
using LongBeach.Application.Abstractions;
using LongBeach.Application.Operations;
using LongBeach.Contracts.Bar;
using LongBeach.Domain.Bar;
using LongBeach.Domain.Identity;
using LongBeach.Infrastructure.Bar;
using LongBeach.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace LongBeach.IntegrationTests;

public sealed class BarChecklistPostgresTests
{
    private sealed class Clock : TimeProvider
    {
        public DateTimeOffset Now = new(2026, 12, 14, 15, 0, 0, TimeSpan.Zero);
        public override DateTimeOffset GetUtcNow() => Now;
    }

    [Fact]
    public async Task Only_owner_accounts_change_the_list()
    {
        await using var factory = new LongBeachWebApplicationFactory(); using var client = factory.CreateClient();
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync("/api/v1/bar/checklist")).StatusCode);
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", ProfileAuthorizationTests.Token(Guid.NewGuid(), ["Operations"], ["bar:sales:read"]));
        var body = new StringContent($"{{\"id\":\"{Guid.NewGuid()}\",\"title\":\"Varrer\"}}", Encoding.UTF8, "application/json");
        var add = await client.PostAsync("/api/v1/bar/checklist/items", body);
        Assert.Equal(HttpStatusCode.Forbidden, add.StatusCode);
        Assert.Contains("Somente os donos", await add.Content.ReadAsStringAsync());
        Assert.Equal(HttpStatusCode.Forbidden, (await client.DeleteAsync($"/api/v1/bar/checklist/items/{Guid.NewGuid()}")).StatusCode);
    }

    [PostgresFact]
    public async Task Marks_belong_to_one_day_and_repeating_a_request_changes_nothing()
    {
        var connection = new NpgsqlConnectionStringBuilder(Environment.GetEnvironmentVariable("LONG_BEACH_TEST_DATABASE_URL")) { Pooling = false };
        var schema = "checklist_" + Guid.NewGuid().ToString("N");
        await using var admin = new NpgsqlConnection(connection.ConnectionString);
        await admin.OpenAsync();
        await using (var command = new NpgsqlCommand($"""
            DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='longbeach_runtime') THEN CREATE ROLE longbeach_runtime NOLOGIN; END IF; END $$;
            CREATE SCHEMA {schema};
            """, admin)) await command.ExecuteNonQueryAsync();
        try
        {
            connection.SearchPath = schema;
            var clock = new Clock();
            await using var db = new LongBeachDbContext(new DbContextOptionsBuilder<LongBeachDbContext>().UseNpgsql(connection.ConnectionString).Options, TimeProvider.System);
            await db.Database.MigrateAsync();
            var person = User.Create("Atendente Teste", $"{Guid.NewGuid():N}@example.invalid", "hash-de-teste");
            db.Add(person); await db.SaveChangesAsync();
            var list = new BarChecklistService(db, new NullAuditContext(), clock);
            var today = ArenaClock.Today(clock.Now).ToString("yyyy-MM-dd");

            Assert.Empty((await list.Today(default)).Items);
            var sweep = new ChecklistEntryInput(Guid.NewGuid(), "  Varrer a arena ");
            await list.Add(sweep, person.Id, default);
            await list.Add(sweep, person.Id, default);
            var count = new ChecklistEntryInput(Guid.NewGuid(), "Contar o estoque");
            var added = await list.Add(count, person.Id, default);
            Assert.Equal(["Varrer a arena", "Contar o estoque"], added.Items.Select(x => x.Title));
            Assert.Equal(409, (await Assert.ThrowsAsync<BarRuleException>(() => list.Add(sweep with { Title = "Outro" }, person.Id, default))).StatusCode);

            var check = new ChecklistCheckInput(today, true);
            await list.Check(sweep.Id, check, person.Id, default);
            var marked = await list.Check(sweep.Id, check, person.Id, default);
            var first = Assert.Single(marked.Items, x => x.Checked);
            Assert.Equal("Atendente Teste", first.CheckedBy);
            Assert.Equal(1, await db.AuditLogs.CountAsync(x => x.Action == "BarChecklistChecked"));
            Assert.DoesNotContain((await list.Check(sweep.Id, check with { Checked = false }, person.Id, default)).Items, x => x.Checked);
            await list.Check(sweep.Id, check, person.Id, default);

            // The next day starts clean and refuses marks sent by yesterday's screen.
            clock.Now = clock.Now.AddDays(1);
            Assert.DoesNotContain((await list.Today(default)).Items, x => x.Checked);
            Assert.Equal(409, (await Assert.ThrowsAsync<BarRuleException>(() => list.Check(count.Id, check, person.Id, default))).StatusCode);

            Assert.Equal(["Contar o estoque"], (await list.Remove(sweep.Id, person.Id, default)).Items.Select(x => x.Title));
            Assert.Equal(404, (await Assert.ThrowsAsync<BarRuleException>(() => list.Remove(sweep.Id, person.Id, default))).StatusCode);
        }
        finally
        {
            await using var drop = new NpgsqlCommand($"DROP SCHEMA {schema} CASCADE", admin);
            await drop.ExecuteNonQueryAsync();
        }
    }
}
