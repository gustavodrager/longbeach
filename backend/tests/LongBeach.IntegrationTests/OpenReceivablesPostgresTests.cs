using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Nodes;
using LongBeach.Application.Operations;
using LongBeach.Application.Staff;
using LongBeach.Contracts.Staff;
using LongBeach.Domain.Identity;
using LongBeach.Domain.Operations;
using LongBeach.Infrastructure.Persistence;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using static LongBeach.IntegrationTests.OperationalPostgresTests;

namespace LongBeach.IntegrationTests;

/// <summary>ADR-029, D2: o atendente lista o que está em aberto e registra o recebimento, e só isso.</summary>
public sealed class OpenReceivablesPostgresTests
{
    private static readonly Guid Attendant = Guid.NewGuid();
    private static readonly Guid Unmanaged = Guid.NewGuid();
    private static readonly Guid WithoutMenu = Guid.NewGuid();
    // O servidor compara com a data de São Paulo; a de UTC adianta um dia entre 00h e 03h UTC.
    private static string Past(int days) => ArenaClock.Today(TimeProvider.System).AddDays(-days).ToString("yyyy-MM-dd");

    /// <summary>Resolve o acesso da equipe com o cálculo real do catálogo, para cada conta de teste.</summary>
    private sealed class TestStaff : IStaffAuthorization
    {
        public StaffAuthorizationResult Resolve(User user)
        {
            string[]? menus = user.Id == Attendant ? ["receivables"] : user.Id == WithoutMenu ? ["customers"] : null;
            string[]? actions = user.Id == Attendant ? ["receivables.operate"] : user.Id == WithoutMenu ? ["customers.operate"] : null;
            if (menus is null || actions is null) return new(ProfileAccess.Permissions(user.GetRoleNames(), []), false, null);
            var type = new StaffAccessType(Guid.NewGuid(), "atendente", "Atendente", SystemRoles.Operations, menus, actions);
            return new(StaffAccessCatalog.Permissions(type), false, new("atendente", "Atendente", SystemRoles.Operations, menus, actions, StaffAccessCatalog.Home(menus, actions)));
        }
        public bool IsOwner(User user) => false;
    }

    private static async Task<WebApplicationFactory<Program>> Start()
    {
        TestSessionUsers.Register(Attendant, SystemRoles.Operations);
        TestSessionUsers.Register(Unmanaged, SystemRoles.Operations);
        TestSessionUsers.Register(WithoutMenu, SystemRoles.Operations);
        var factory = Factory().WithWebHostBuilder(builder => builder.ConfigureServices(services => services.Replace(ServiceDescriptor.Singleton<IStaffAuthorization>(new TestStaff()))));
        await Migrate(factory);
        return factory;
    }

    private static HttpClient As(WebApplicationFactory<Program> factory, Guid? user)
    {
        var client = factory.CreateClient();
        client.DefaultRequestHeaders.Authorization = user is null ? Header("Manager") : new AuthenticationHeaderValue("Bearer", ProfileAuthorizationTests.Token(user.Value, [SystemRoles.Operations], []));
        return client;
    }

    private static async Task Seed(WebApplicationFactory<Program> factory, params (Guid Id, string Kind, JsonObject Body)[] rows)
    {
        await using var scope = factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<LongBeachDbContext>();
        foreach (var (id, kind, body) in rows) db.OperationalRecords.Add(new OperationalRecord(id, kind, body["name"]!.GetValue<string>(), body.ToJsonString()));
        await db.SaveChangesAsync();
    }

    private static (Guid, string, JsonObject) Entry(Guid id, string name, string direction = "Receber", string status = "Pendente", string due = "2026-01-10", Guid? reservation = null, string notes = "") =>
        (id, "financeEntries", new JsonObject
        {
            ["id"] = id.ToString(), ["name"] = name, ["origin"] = "Arena", ["direction"] = direction, ["amount"] = 100, ["dueDate"] = due, ["status"] = status,
            ["allocationScope"] = "Shared", ["businessUnitId"] = null, ["version"] = 1, ["notes"] = notes,
            ["sourceKind"] = reservation is null ? "" : "reservations", ["sourceId"] = reservation?.ToString() ?? ""
        });

    [PostgresFact]
    public async Task The_attendant_lists_only_open_receivables_without_internal_data_and_receives_them_with_the_audit_of_the_attendant()
    {
        await using var factory = await Start();
        // O banco de teste é compartilhado: tudo é filtrado por um marcador único desta execução.
        var tag = "d2" + Guid.NewGuid().ToString("N")[..10]; var only = "?search=" + tag;
        Guid reservation = Guid.NewGuid(), late = Guid.NewGuid(), future = Guid.NewGuid(), expense = Guid.NewGuid(), paid = Guid.NewGuid();
        await Seed(factory,
            (reservation, "reservations", new JsonObject { ["id"] = reservation.ToString(), ["name"] = "Quadra 1 · Ana", ["customerName"] = $"Ana {tag}", ["version"] = 1 }),
            Entry(late, $"Reserva de sábado {tag}", due: Past(5), reservation: reservation, notes: "observação interna do gestor"),
            Entry(future, $"Mensalidade sem origem {tag}", due: "2099-01-01"),
            Entry(expense, $"Aluguel da quadra {tag}", direction: "Pagar"),
            Entry(paid, $"Já recebido {tag}", status: "Pago"));

        using var attendant = As(factory, Attendant);
        var listing = await attendant.GetAsync("/api/v1/receivables/open" + only);
        Assert.Equal(HttpStatusCode.OK, listing.StatusCode);
        var raw = await listing.Content.ReadAsStringAsync();
        Assert.DoesNotContain("observação interna", raw);
        var page = JsonDocument.Parse(raw).RootElement;
        var items = page.GetProperty("items").EnumerateArray().ToArray();
        Assert.Equal(2, page.GetProperty("total").GetInt32());
        Assert.Equal([late.ToString(), future.ToString()], items.Select(x => x.GetProperty("id").GetString()!).ToArray());
        Assert.Equal($"Ana {tag}", items[0].GetProperty("customerName").GetString());
        Assert.False(items[0].GetProperty("customerRegistered").GetBoolean());
        Assert.Equal(5, items[0].GetProperty("daysLate").GetInt32());
        Assert.Equal("", items[1].GetProperty("customerName").GetString());
        Assert.Equal(0, items[1].GetProperty("daysLate").GetInt32());
        Assert.Equal(1, items[0].GetProperty("version").GetInt32());

        var search = JsonDocument.Parse(await attendant.GetStringAsync("/api/v1/receivables/open?search=" + Uri.EscapeDataString($"ana {tag}"))).RootElement;
        Assert.Equal(1, search.GetProperty("total").GetInt32());
        var paged = JsonDocument.Parse(await attendant.GetStringAsync("/api/v1/receivables/open" + only + "&pageSize=1&page=2")).RootElement;
        Assert.Equal(2, paged.GetProperty("total").GetInt32()); Assert.Single(paged.GetProperty("items").EnumerateArray());

        // O atendente não ganha leitura do financeiro, histórico, estorno nem o restante.
        foreach (var path in new[] { "/api/v1/operations/financeEntries", $"/api/v1/receivables/{late}/receipts", "/api/v1/expenses" })
            Assert.Equal(HttpStatusCode.Forbidden, (await attendant.GetAsync(path)).StatusCode);
        var reversal = await attendant.PostAsJsonAsync($"/api/v1/receivables/{late}/receipts/{Guid.NewGuid()}/reversal", new { operationId = Guid.NewGuid(), version = 1, reason = "teste" });
        Assert.Equal(HttpStatusCode.Forbidden, reversal.StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await attendant.PutAsJsonAsync($"/api/v1/operations/financeEntries/{late}", new { })).StatusCode);

        // O valor é o do lançamento: o atendente não escolhe quanto.
        var wrong = await attendant.PostAsJsonAsync($"/api/v1/receivables/{late}/receipts", new { operationId = Guid.NewGuid(), amount = 10m, receivedDate = Past(0), version = 1, method = "Pix", notes = (string?)null });
        Assert.Equal(HttpStatusCode.BadRequest, wrong.StatusCode);
        var received = await attendant.PostAsJsonAsync($"/api/v1/receivables/{late}/receipts", new { operationId = Guid.NewGuid(), amount = 100m, receivedDate = Past(0), version = 1, method = "Dinheiro", notes = (string?)null });
        Assert.Equal(HttpStatusCode.OK, received.StatusCode);
        Assert.Equal("Pago", (await Read(received)).GetProperty("status").GetString());
        Assert.Equal(1, JsonDocument.Parse(await attendant.GetStringAsync("/api/v1/receivables/open" + only)).RootElement.GetProperty("total").GetInt32());

        await using var scope = factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<LongBeachDbContext>();
        Assert.Contains(await db.AuditLogs.AsNoTracking().Where(x => x.Action == "EntryReceiptRecorded").ToListAsync(), x => x.ActorUserId == Attendant);
    }

    [PostgresFact]
    public async Task Without_the_receivables_menu_or_a_managed_access_type_nobody_reaches_the_desk_but_management_still_does()
    {
        await using var factory = await Start();
        var entry = Guid.NewGuid();
        await Seed(factory, Entry(entry, "Mensalidade de teste"));
        var receipt = new { operationId = Guid.NewGuid(), amount = 100m, receivedDate = Past(0), version = 1, method = "Pix", notes = (string?)null };

        foreach (var user in new[] { Unmanaged, WithoutMenu })
        {
            using var client = As(factory, user);
            Assert.Equal(HttpStatusCode.Forbidden, (await client.GetAsync("/api/v1/receivables/open")).StatusCode);
            Assert.Equal(HttpStatusCode.Forbidden, (await client.PostAsJsonAsync($"/api/v1/receivables/{entry}/receipts", receipt)).StatusCode);
        }

        using var manager = As(factory, null);
        Assert.Equal(HttpStatusCode.OK, (await manager.GetAsync("/api/v1/receivables/open")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await manager.PostAsJsonAsync($"/api/v1/receivables/{entry}/receipts", receipt)).StatusCode);
    }
}
