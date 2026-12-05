using LongBeach.Contracts.Bar;
using LongBeach.Domain.Bar;
using LongBeach.Domain.Identity;
using LongBeach.Infrastructure.Bar;
using LongBeach.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace LongBeach.IntegrationTests;

public sealed class BarShoppingListPostgresTests
{
    [PostgresFact]
    public async Task Entries_are_ordered_settled_and_never_duplicated_and_runtime_cannot_delete_them()
    {
        var connection = new NpgsqlConnectionStringBuilder(Environment.GetEnvironmentVariable("LONG_BEACH_TEST_DATABASE_URL")) { Pooling = false };
        var schema = "shopping_" + Guid.NewGuid().ToString("N");
        await using var admin = new NpgsqlConnection(connection.ConnectionString);
        await admin.OpenAsync();
        await using (var command = new NpgsqlCommand($"""
            DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='longbeach_runtime') THEN CREATE ROLE longbeach_runtime NOLOGIN; END IF; END $$;
            CREATE SCHEMA {schema};
            """, admin)) await command.ExecuteNonQueryAsync();
        try
        {
            connection.SearchPath = schema;
            await using var db = new LongBeachDbContext(new DbContextOptionsBuilder<LongBeachDbContext>().UseNpgsql(connection.ConnectionString).Options, TimeProvider.System);
            await db.Database.MigrateAsync();
            var person = User.Create("Atendente Teste", $"{Guid.NewGuid():N}@example.invalid", "hash-de-teste");
            db.Add(person); await db.SaveChangesAsync();
            var list = new BarShoppingListService(db, TimeProvider.System);

            var first = new ShoppingItemInput(Guid.NewGuid(), "Purchase", "Copos", "2 pacotes");
            await list.Add(first, person.Id, default);
            await list.Add(first, person.Id, default);
            var urgent = new ShoppingItemInput(Guid.NewGuid(), "Service", "Consertar freezer", Urgent: true);
            var added = await list.Add(urgent, person.Id, default);
            Assert.Equal(["Consertar freezer", "Copos"], added.Open.Select(x => x.Description));
            Assert.All(added.Open, x => Assert.Equal("Atendente Teste", x.CreatedBy));
            var reused = await Assert.ThrowsAsync<BarRuleException>(() => list.Add(first with { Description = "Pratos" }, person.Id, default));
            Assert.Equal(409, reused.StatusCode);

            var done = await list.Change(first.Id, "done", person.Id, default);
            Assert.Equal("Atendente Teste", Assert.Single(done.Done).ResolvedBy);
            var removed = await list.Change(urgent.Id, "remove", person.Id, default);
            Assert.Empty(removed.Open);
            Assert.Single(removed.Done);
            Assert.Equal(2, await db.Set<BarShoppingItem>().CountAsync());

            foreach (var (privilege, expected) in new[] { ("SELECT", true), ("INSERT", true), ("UPDATE", true), ("DELETE", false) })
                Assert.Equal(expected, await db.Database.SqlQuery<bool>($"SELECT has_table_privilege('longbeach_runtime',quote_ident(current_schema())||'.bar_shopping_items',{privilege}) AS \"Value\"").SingleAsync());
        }
        finally
        {
            await using var drop = new NpgsqlCommand($"DROP SCHEMA {schema} CASCADE", admin);
            await drop.ExecuteNonQueryAsync();
        }
    }
}
