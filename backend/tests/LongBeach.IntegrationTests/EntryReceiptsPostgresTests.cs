using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using LongBeach.Domain.Auditing;
using LongBeach.Domain.Bar;
using LongBeach.Infrastructure.Persistence;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using static LongBeach.IntegrationTests.OperationalPostgresTests;

namespace LongBeach.IntegrationTests;

public sealed class EntryReceiptsPostgresTests
{
    private static string Past => DateOnly.FromDateTime(DateTime.UtcNow).AddDays(-2).ToString("yyyy-MM-dd");

    private static JsonObject Entry(Guid id, string direction = "Receber") => new()
    {
        ["id"] = id.ToString(), ["name"] = "Mensalidade de teste", ["origin"] = "Arena", ["direction"] = direction, ["amount"] = 100,
        ["dueDate"] = "2026-10-10", ["status"] = "Pendente", ["allocationScope"] = "Shared", ["businessUnitId"] = null
    };

    private static object Receipt(Guid operation, int version, decimal amount = 100m, string method = "Pix", string? date = null) =>
        new { operationId = operation, amount, receivedDate = date ?? Past, version, method, notes = "Conferido no balcão" };

    private static async Task<(HttpClient Client, JsonObject Created)> Create(WebApplicationFactoryHandle f, Guid id, string direction = "Receber")
    {
        var client = f.Factory.CreateClient(); client.DefaultRequestHeaders.Authorization = Header("Manager");
        var create = await client.PutAsJsonAsync($"/api/v1/operations/financeEntries/{id}", Entry(id, direction));
        Assert.Equal(HttpStatusCode.Created, create.StatusCode);
        return (client, JsonNode.Parse((await Read(create)).GetRawText())!.AsObject());
    }

    private sealed class WebApplicationFactoryHandle(WebApplicationFactory<Program> factory) : IAsyncDisposable
    {
        public WebApplicationFactory<Program> Factory { get; } = factory;
        public ValueTask DisposeAsync() => Factory.DisposeAsync();
    }

    private static async Task<WebApplicationFactoryHandle> Start() { var f = Factory(); await Migrate(f); return new(f); }

    [PostgresFact]
    public async Task Full_receipt_records_the_journal_the_audit_and_blocks_generic_edits_of_money()
    {
        await using var f = await Start(); var id = Guid.NewGuid();
        var (client, created) = await Create(f, id); using var _ = client;
        var path = $"/api/v1/receivables/{id}/receipts";
        var version = created["version"]!.GetValue<int>();

        Assert.Empty((await Read(await client.GetAsync(path))).GetProperty("items").EnumerateArray());
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PostAsJsonAsync(path, Receipt(Guid.NewGuid(), version, amount: 50m))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PostAsJsonAsync(path, Receipt(Guid.NewGuid(), version, date: DateOnly.FromDateTime(DateTime.UtcNow).AddDays(3).ToString("yyyy-MM-dd")))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PostAsJsonAsync(path, Receipt(Guid.NewGuid(), version, method: "Cheque"))).StatusCode);

        var operation = Guid.NewGuid();
        var received = await client.PostAsJsonAsync(path, Receipt(operation, version)); Assert.Equal(HttpStatusCode.OK, received.StatusCode);
        var history = await Read(received);
        Assert.Equal("Pago", history.GetProperty("status").GetString()); Assert.Equal(Past, history.GetProperty("paidDate").GetString());
        Assert.Equal(version + 1, history.GetProperty("version").GetInt32());
        var items = history.GetProperty("items").EnumerateArray().ToArray(); Assert.Single(items);
        Assert.Equal("Receipt", items[0].GetProperty("type").GetString()); Assert.Equal(100m, items[0].GetProperty("amount").GetDecimal());
        Assert.Equal("Pix", items[0].GetProperty("method").GetString()); Assert.False(items[0].GetProperty("reversed").GetBoolean());

        var replay = await client.PostAsJsonAsync(path, Receipt(operation, version)); Assert.Equal(HttpStatusCode.OK, replay.StatusCode);
        Assert.Single((await Read(replay)).GetProperty("items").EnumerateArray());
        Assert.Equal(HttpStatusCode.Conflict, (await client.PostAsJsonAsync(path, Receipt(operation, version, method: "Dinheiro"))).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await client.PostAsJsonAsync(path, Receipt(Guid.NewGuid(), version))).StatusCode);

        var saved = JsonNode.Parse((await Read(await client.GetAsync("/api/v1/operations/financeEntries"))).EnumerateArray()
            .Single(x => x.GetProperty("id").GetString() == id.ToString()).GetRawText())!.AsObject();
        Assert.Equal("Pago", saved["status"]!.GetValue<string>()); Assert.NotNull(saved["receipt"]);
        var changedAmount = JsonNode.Parse(saved.ToJsonString())!.AsObject(); changedAmount["amount"] = 120;
        Assert.Equal(HttpStatusCode.Conflict, (await client.PutAsJsonAsync($"/api/v1/operations/financeEntries/{id}", changedAmount)).StatusCode);
        var reopened = JsonNode.Parse(saved.ToJsonString())!.AsObject(); reopened["status"] = "Pendente"; reopened["paidDate"] = "";
        Assert.Equal(HttpStatusCode.Conflict, (await client.PutAsJsonAsync($"/api/v1/operations/financeEntries/{id}", reopened)).StatusCode);
        var renamed = JsonNode.Parse(saved.ToJsonString())!.AsObject(); renamed["name"] = "Mensalidade conferida"; renamed["receipt"] = new JsonObject { ["id"] = "forjado" };
        var rename = await client.PutAsJsonAsync($"/api/v1/operations/financeEntries/{id}", renamed); Assert.Equal(HttpStatusCode.OK, rename.StatusCode);
        Assert.Equal(operation.ToString(), JsonNode.Parse((await Read(rename)).GetRawText())!["receipt"]!["id"]!.GetValue<string>());

        await using var scope = f.Factory.Services.CreateAsyncScope(); var db = scope.ServiceProvider.GetRequiredService<LongBeachDbContext>();
        var audit = await db.Set<AuditLog>().Where(x => x.ResourceId == id.ToString() && x.Action == "EntryReceiptRecorded").SingleAsync();
        var recorded = JsonNode.Parse(audit.MetadataJson)!;
        Assert.Equal("Pendente", recorded["before"]!["status"]!.GetValue<string>()); Assert.Equal("Pago", recorded["after"]!["status"]!.GetValue<string>());
        Assert.Equal(100m, recorded["after"]!["amount"]!.GetValue<decimal>()); Assert.Equal(Past, recorded["after"]!["paidDate"]!.GetValue<string>());
        Assert.Equal("Pix", recorded["method"]!.GetValue<string>()); Assert.DoesNotContain("Conferido no balcão", audit.MetadataJson);
        Assert.NotNull(audit.ActorUserId);
        var journal = await db.OperationalRecords.SingleAsync(x => x.Id == operation);
        journal.Update(journal.Name, "{}");
        await Assert.ThrowsAsync<BarRuleException>(() => db.SaveChangesAsync());
    }

    [PostgresFact]
    public async Task Reversal_reopens_the_entry_keeps_the_journal_and_allows_a_new_receipt()
    {
        await using var f = await Start(); var id = Guid.NewGuid();
        var (client, created) = await Create(f, id); using var _ = client;
        var path = $"/api/v1/receivables/{id}/receipts"; var first = Guid.NewGuid();
        var version = created["version"]!.GetValue<int>();
        var afterReceipt = await Read(await client.PostAsJsonAsync(path, Receipt(first, version)));
        var current = afterReceipt.GetProperty("version").GetInt32();

        var reversalOp = Guid.NewGuid(); var reversalPath = $"{path}/{first}/reversal";
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PostAsJsonAsync(reversalPath, new { operationId = Guid.NewGuid(), version = current, reason = "  " })).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await client.PostAsJsonAsync(reversalPath, new { operationId = Guid.NewGuid(), version = current - 1, reason = "Valor errado" })).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await client.PostAsJsonAsync($"{path}/{Guid.NewGuid()}/reversal", new { operationId = Guid.NewGuid(), version = current, reason = "Valor errado" })).StatusCode);
        var reversed = await client.PostAsJsonAsync(reversalPath, new { operationId = reversalOp, version = current, reason = "Valor errado" });
        Assert.Equal(HttpStatusCode.OK, reversed.StatusCode);
        var history = await Read(reversed);
        Assert.Equal("Pendente", history.GetProperty("status").GetString()); Assert.Equal("", history.GetProperty("paidDate").GetString());
        var items = history.GetProperty("items").EnumerateArray().ToArray(); Assert.Equal(2, items.Length);
        Assert.True(items.Single(x => x.GetProperty("type").GetString() == "Receipt").GetProperty("reversed").GetBoolean());
        Assert.Equal("Valor errado", items.Single(x => x.GetProperty("type").GetString() == "Reversal").GetProperty("reason").GetString());

        Assert.Equal(HttpStatusCode.OK, (await client.PostAsJsonAsync(reversalPath, new { operationId = reversalOp, version = current, reason = "Valor errado" })).StatusCode);
        Assert.Equal(2, (await Read(await client.GetAsync(path))).GetProperty("items").GetArrayLength());
        Assert.Equal(HttpStatusCode.Conflict, (await client.PostAsJsonAsync(reversalPath, new { operationId = Guid.NewGuid(), version = history.GetProperty("version").GetInt32(), reason = "Outra vez" })).StatusCode);

        var second = await client.PostAsJsonAsync(path, Receipt(Guid.NewGuid(), history.GetProperty("version").GetInt32(), method: "Dinheiro"));
        Assert.Equal(HttpStatusCode.OK, second.StatusCode); Assert.Equal("Pago", (await Read(second)).GetProperty("status").GetString());

        await using var scope = f.Factory.Services.CreateAsyncScope(); var db = scope.ServiceProvider.GetRequiredService<LongBeachDbContext>();
        var audit = await db.Set<AuditLog>().SingleAsync(x => x.ResourceId == id.ToString() && x.Action == "EntryReceiptReversed");
        var undone = JsonNode.Parse(audit.MetadataJson)!;
        Assert.Equal("Pago", undone["before"]!["status"]!.GetValue<string>()); Assert.Equal("Pendente", undone["after"]!["status"]!.GetValue<string>());
        Assert.Equal(first.ToString(), undone["receiptId"]!.GetValue<string>()); Assert.DoesNotContain("Valor errado", audit.MetadataJson);
    }

    [PostgresFact]
    public async Task Payables_and_unknown_entries_are_refused_and_permissions_are_enforced()
    {
        await using var f = await Start(); var payable = Guid.NewGuid();
        var (client, created) = await Create(f, payable, "Pagar"); using var _ = client;
        var version = created["version"]!.GetValue<int>();
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PostAsJsonAsync($"/api/v1/receivables/{payable}/receipts", Receipt(Guid.NewGuid(), version))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PostAsJsonAsync($"/api/v1/receivables/{Guid.NewGuid()}/receipts", Receipt(Guid.NewGuid(), 1))).StatusCode);

        var receivable = Guid.NewGuid(); var (other, entry) = await Create(f, receivable); using var __ = other;
        using var anonymous = f.Factory.CreateClient();
        Assert.Equal(HttpStatusCode.Unauthorized, (await anonymous.GetAsync($"/api/v1/receivables/{receivable}/receipts")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await anonymous.PostAsJsonAsync($"/api/v1/receivables/{receivable}/receipts", Receipt(Guid.NewGuid(), 1))).StatusCode);

        // O atendente (perfil Operations) não tem permissão financeira: não lê nem registra recebimento.
        using var attendant = f.Factory.CreateClient(); attendant.DefaultRequestHeaders.Authorization = Header("Operations");
        Assert.Equal(HttpStatusCode.Forbidden, (await attendant.GetAsync($"/api/v1/receivables/{receivable}/receipts")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await attendant.PostAsJsonAsync($"/api/v1/receivables/{receivable}/receipts", Receipt(Guid.NewGuid(), entry["version"]!.GetValue<int>()))).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await attendant.PostAsJsonAsync($"/api/v1/receivables/{receivable}/receipts/{Guid.NewGuid()}/reversal", new { operationId = Guid.NewGuid(), version = 1, reason = "teste" })).StatusCode);
        Assert.Equal("Pendente", (await Read(await other.GetAsync($"/api/v1/receivables/{receivable}/receipts"))).GetProperty("status").GetString());
    }
}
