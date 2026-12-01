using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Nodes;
using LongBeach.Application.Operations;
using LongBeach.Domain.Auditing;
using LongBeach.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using static LongBeach.IntegrationTests.OperationalPostgresTests;
namespace LongBeach.IntegrationTests;

public sealed class RentalGroupsPostgresTests
{
    private static async Task<JsonObject> Setup(HttpClient client, string policy = "Incluído", decimal? amount = 400)
    {
        var court = Guid.NewGuid(); var group = Guid.NewGuid(); var member = Guid.NewGuid();
        var savedCourt = await client.PutAsJsonAsync($"/api/v1/operations/courts/{court}", new { id = court, name = "Quadra mensalistas teste", status = "Disponível", openingTime = "06:00", closingTime = "24:00", operatingDays = new[] { 1, 2, 3, 4, 5 } });
        Assert.Equal(HttpStatusCode.Created, savedCourt.StatusCode);
        var body = JsonSerializer.SerializeToNode(new { id = group, name = "Turma mensalista teste", courtId = court, weekDay = 5, startTime = "22:00", endTime = "24:00", startDate = "2026-10-01", endDate = "", status = "Ativo", capacity = 12, organizerId = member, backupId = "", members = new[] { new { id = member, name = "Integrante de teste", phone = "11987654321", status = "Ativo" } }, monthlyAmount = amount, extraAmount = (decimal?)100, fifthPolicy = policy, dueDay = 31, sport = "Futevôlei", notes = "" })!.AsObject();
        var response = await client.PutAsJsonAsync($"/api/v1/operations/rentalGroups/{group}", body); Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return JsonNode.Parse(await response.Content.ReadAsStringAsync())!.AsObject();
    }
    private static string GroupPath(JsonObject group) => $"/api/v1/rentals/groups/{group["id"]}";
    [PostgresFact]
    public async Task Legacy_restricted_and_empty_days_allow_month_generation_for_every_weekday()
    {
        await using var factory = Factory(); using var client = factory.CreateClient(); await Migrate(factory);
        client.DefaultRequestHeaders.Authorization = Header("Manager");
        foreach (var empty in new[] { false, true })
        foreach (var weekday in Enumerable.Range(0, 7))
        {
            var group = await Setup(client, amount: null); var courtId = Guid.Parse(group["courtId"]!.ToString());
            await using (var scope = factory.Services.CreateAsyncScope())
            {
                var db = scope.ServiceProvider.GetRequiredService<LongBeachDbContext>();
                var court = await db.OperationalRecords.SingleAsync(r => r.Id == courtId);
                var payload = JsonNode.Parse(court.Payload)!.AsObject();
                payload["operatingDays"] = empty ? new JsonArray() : new JsonArray(1, 2, 3, 4, 5);
                court.Update(court.Name, payload.ToJsonString()); await db.SaveChangesAsync();
            }
            group["weekDay"] = weekday; group["name"] = $"Mensalista diário {weekday}";
            var saved = await client.PutAsJsonAsync($"/api/v1/operations/rentalGroups/{group["id"]}", group);
            Assert.Equal(HttpStatusCode.OK, saved.StatusCode);
            var preview = await Read(await client.GetAsync(GroupPath(group) + "/months/2026-11/preview"));
            Assert.Empty(preview.GetProperty("errors").EnumerateArray());
            var expected = preview.GetProperty("dates").EnumerateArray().Select(d => d.GetString()!).ToArray();
            Assert.NotEmpty(expected); Assert.All(expected, date => Assert.Equal(weekday, (int)DateOnly.Parse(date).DayOfWeek));
            var generated = await client.PostAsJsonAsync(GroupPath(group) + "/months", new { month = "2026-11", groupVersion = 2, createCharge = false });
            Assert.Equal(HttpStatusCode.OK, generated.StatusCode);
            var month = await Read(generated);
            Assert.Equal(expected, month.GetProperty("dates").EnumerateArray().Select(d => d.GetString()!).ToArray());
            await using var verifyScope = factory.Services.CreateAsyncScope();
            var verify = verifyScope.ServiceProvider.GetRequiredService<LongBeachDbContext>();
            var groupId = Guid.Parse(group["id"]!.ToString());
            var reservationIds = expected.Select(date => RentalGroupRules.StableId("reservation", groupId, date)).ToArray();
            Assert.Equal(expected.Length, await verify.OperationalRecords.CountAsync(r => r.Kind == "reservations" && reservationIds.Contains(r.Id)));
            var legacy = JsonDocument.Parse((await verify.OperationalRecords.SingleAsync(r => r.Id == courtId)).Payload).RootElement;
            Assert.Equal(empty ? 0 : 5, legacy.GetProperty("operatingDays").GetArrayLength());
        }
    }
    [PostgresFact]
    public async Task Five_Fridays_midnight_month_keeps_monthly_amount_generates_once_and_replay_preserves_changes_and_single_charge()
    {
        await using var factory = Factory(); using var client = factory.CreateClient(); await Migrate(factory); client.DefaultRequestHeaders.Authorization = Header("Manager"); var group = await Setup(client, "Extra"); var path = GroupPath(group);
        var preview = await Read(await client.GetAsync(path + "/months/2026-10/preview")); Assert.Equal(5, preview.GetProperty("dates").GetArrayLength()); Assert.Equal(400, preview.GetProperty("amount").GetDecimal()); Assert.Empty(preview.GetProperty("errors").EnumerateArray());
        var request = new { month = "2026-10", groupVersion = 1, createCharge = true };
        var attempts = await Task.WhenAll(client.PostAsJsonAsync(path + "/months", request), client.PostAsJsonAsync(path + "/months", request)); Assert.All(attempts, r => Assert.Equal(HttpStatusCode.OK, r.StatusCode));
        var cycle = await Read(attempts[0]); var cycleId = cycle.GetProperty("id").GetGuid();
        var reservations = (await Read(await client.GetAsync("/api/v1/operations/reservations"))).EnumerateArray().Where(r => RentalGroupRules.Id(r, "rentalGroupId") == Guid.Parse(group["id"]!.ToString())).ToArray(); Assert.Equal(5, reservations.Length); Assert.All(reservations, r => { Assert.Equal(0, r.GetProperty("amount").GetDecimal()); Assert.Equal("24:00", r.GetProperty("endTime").GetString()); });
        var edit = JsonNode.Parse(reservations[0].GetRawText())!.AsObject(); edit["status"] = "Cancelada"; var reservationPath = $"/api/v1/operations/reservations/{edit["id"]}";
        Assert.Equal(HttpStatusCode.OK, (await client.PutAsJsonAsync(reservationPath, edit)).StatusCode);
        edit["rentalGroupId"] = Guid.NewGuid().ToString(); Assert.Equal(HttpStatusCode.BadRequest, (await client.PutAsJsonAsync(reservationPath, edit)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await client.PostAsJsonAsync(path + "/months", request)).StatusCode);
        var entries = (await Read(await client.GetAsync("/api/v1/operations/financeEntries"))).EnumerateArray().Where(e => RentalGroupRules.Id(e, "sourceId") == cycleId).ToArray(); var charge = Assert.Single(entries); Assert.Equal(400, charge.GetProperty("amount").GetDecimal()); Assert.Equal("Pendente", charge.GetProperty("status").GetString());
        var duplicate = JsonNode.Parse(charge.GetRawText())!.AsObject(); duplicate["id"] = Guid.NewGuid().ToString(); duplicate["version"] = 0; Assert.Equal(HttpStatusCode.BadRequest, (await client.PutAsJsonAsync($"/api/v1/operations/financeEntries/{duplicate["id"]}", duplicate)).StatusCode);
        var unlink = JsonNode.Parse(charge.GetRawText())!.AsObject(); unlink.Remove("sourceId"); Assert.Equal(HttpStatusCode.BadRequest, (await client.PutAsJsonAsync($"/api/v1/operations/financeEntries/{unlink["id"]}", unlink)).StatusCode);
        await using var scope = factory.Services.CreateAsyncScope(); var db = scope.ServiceProvider.GetRequiredService<LongBeachDbContext>(); Assert.True(await db.Set<AuditLog>().AnyAsync(a => a.ResourceId == cycleId.ToString()));
        Assert.Equal("Cancelada", JsonDocument.Parse((await db.OperationalRecords.SingleAsync(r => r.Id == Guid.Parse(edit["id"]!.ToString()))).Payload).RootElement.GetProperty("status").GetString());
    }
    [PostgresFact]
    public async Task Later_conflict_blocks_entire_month()
    {
        await using var factory = Factory(); using var client = factory.CreateClient(); await Migrate(factory); client.DefaultRequestHeaders.Authorization = Header("Manager"); var group = await Setup(client, "A confirmar"); var path = GroupPath(group);
        var id = Guid.NewGuid(); Assert.Equal(HttpStatusCode.Created, (await client.PutAsJsonAsync($"/api/v1/operations/reservations/{id}", new { id, name = "Horário já ocupado", courtId = group["courtId"]!.ToString(), date = "2026-10-30", startTime = "23:00", endTime = "24:00", amount = 0, status = "Confirmada" })).StatusCode);
        var preview = await Read(await client.GetAsync(path + "/months/2026-10/preview")); Assert.Equal(400, preview.GetProperty("amount").GetDecimal()); Assert.Contains(preview.GetProperty("errors").EnumerateArray(), e => e.GetString()!.Contains("2026-10-30"));
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PostAsJsonAsync(path + "/months", new { month = "2026-10", groupVersion = 1, createCharge = true })).StatusCode);
        await using var scope = factory.Services.CreateAsyncScope(); var db = scope.ServiceProvider.GetRequiredService<LongBeachDbContext>(); var groupId = Guid.Parse(group["id"]!.ToString()); Assert.False(await db.OperationalRecords.AnyAsync(r => r.Id == RentalGroupRules.StableId("month", groupId, "2026-10"))); Assert.False(await db.OperationalRecords.AnyAsync(r => r.Id == RentalGroupRules.StableId("reservation", groupId, "2026-10-02")));
    }
    [PostgresFact]
    public async Task Permissions_hide_price_preserve_unknown_and_forbid_student_and_forged_cycles()
    {
        await using var factory = Factory(); using var client = factory.CreateClient(); await Migrate(factory); client.DefaultRequestHeaders.Authorization = Header("Manager"); var group = await Setup(client, amount: null); var path = GroupPath(group);
        client.DefaultRequestHeaders.Authorization = Header("Operations", "projects:read", "projects:write");
        var hidden = (await Read(await client.GetAsync("/api/v1/operations/rentalGroups"))).EnumerateArray().Single(r => RentalGroupRules.Id(r) == Guid.Parse(group["id"]!.ToString())); Assert.Equal(JsonValueKind.Null, hidden.GetProperty("monthlyAmount").ValueKind);
        var edit = JsonNode.Parse(hidden.GetRawText())!.AsObject(); edit["name"] = "Nome corrigido"; Assert.Equal(HttpStatusCode.OK, (await client.PutAsJsonAsync($"/api/v1/operations/rentalGroups/{group["id"]}", edit)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await client.PostAsJsonAsync(path + "/months", new { month = "2026-11", groupVersion = 2, createCharge = true })).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await client.PostAsJsonAsync(path + "/months", new { month = "2026-11", groupVersion = 2, createCharge = false })).StatusCode);
        var cycleId = Guid.NewGuid(); Assert.Equal(HttpStatusCode.BadRequest, (await client.PutAsJsonAsync($"/api/v1/operations/rentalMonths/{cycleId}", new { id = cycleId, name = "Ciclo forjado" })).StatusCode);
        client.DefaultRequestHeaders.Authorization = Header("Manager"); var saved = (await Read(await client.GetAsync("/api/v1/operations/rentalGroups"))).EnumerateArray().Single(r => RentalGroupRules.Id(r) == Guid.Parse(group["id"]!.ToString())); Assert.Equal(JsonValueKind.Null, saved.GetProperty("monthlyAmount").ValueKind);
        client.DefaultRequestHeaders.Authorization = Header("Student"); Assert.Equal(HttpStatusCode.Forbidden, (await client.GetAsync(path + "/months/2026-11/preview")).StatusCode);
    }
    [PostgresFact]
    public async Task Roster_history_and_stale_edits_are_validated_and_attendance_is_no_longer_recorded()
    {
        await using var factory = Factory(); using var client = factory.CreateClient(); await Migrate(factory); client.DefaultRequestHeaders.Authorization = Header("Manager"); var group = await Setup(client); var id = group["id"]!.ToString();
        var edit = group.DeepClone().AsObject(); edit["members"] = new JsonArray(); Assert.Equal(HttpStatusCode.BadRequest, (await client.PutAsJsonAsync($"/api/v1/operations/rentalGroups/{id}", edit)).StatusCode);
        edit = group.DeepClone().AsObject(); edit["version"] = 0; edit["name"] = "Alterado sem versão"; Assert.Equal(HttpStatusCode.Conflict, (await client.PutAsJsonAsync($"/api/v1/operations/rentalGroups/{id}", edit)).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await client.PostAsJsonAsync(GroupPath(group) + "/months", new { month = "2026-11", groupVersion = 0 })).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await client.PostAsJsonAsync(GroupPath(group) + "/months", new { month = "2026-10", groupVersion = 1 })).StatusCode);
        var first = RentalGroupRules.StableId("reservation", Guid.Parse(id), "2026-10-02"); var presenceId = Guid.NewGuid(); var body = new { id = presenceId, name = "Presença mensalista", rentalGroupId = id, reservationId = first, memberId = group["organizerId"]!.ToString(), status = "Presente" };
        var attendance = await client.PutAsJsonAsync($"/api/v1/operations/rentalAttendances/{presenceId}", body);
        Assert.Equal(HttpStatusCode.BadRequest, attendance.StatusCode); Assert.Contains("não é mais registrada", await attendance.Content.ReadAsStringAsync());
    }
    [PostgresFact]
    public async Task Bar_link_routes_are_no_longer_available()
    {
        await using var factory = Factory(); using var client = factory.CreateClient(); await Migrate(factory); client.DefaultRequestHeaders.Authorization = Header("Manager"); var group = await Setup(client); var path = GroupPath(group);
        Assert.Equal(HttpStatusCode.OK, (await client.PostAsJsonAsync(path + "/months", new { month = "2026-10", groupVersion = 1 })).StatusCode);
        var reservation = RentalGroupRules.StableId("reservation", Guid.Parse(group["id"]!.ToString()), "2026-10-02");
        Assert.Contains((await client.GetAsync(path + "/bar?month=2026-10")).StatusCode, new[] { HttpStatusCode.NotFound, HttpStatusCode.MethodNotAllowed });
        Assert.Contains((await client.PutAsJsonAsync(path + $"/bar/{Guid.NewGuid()}", new { reservationId = reservation })).StatusCode, new[] { HttpStatusCode.NotFound, HttpStatusCode.MethodNotAllowed });
        Assert.Contains((await client.DeleteAsync(path + $"/bar/{Guid.NewGuid()}?version=1")).StatusCode, new[] { HttpStatusCode.NotFound, HttpStatusCode.MethodNotAllowed });
    }
    [PostgresFact]
    public async Task Month_generation_creates_the_charge_automatically_only_with_amount_due_date_and_finance_permission()
    {
        await using var factory = Factory(); using var client = factory.CreateClient(); await Migrate(factory); client.DefaultRequestHeaders.Authorization = Header("Manager");
        var group = await Setup(client); var groupId = Guid.Parse(group["id"]!.ToString());
        var generated = await client.PostAsJsonAsync(GroupPath(group) + "/months", new { month = "2026-11", groupVersion = 1, createCharge = false });
        Assert.Equal(HttpStatusCode.OK, generated.StatusCode); Assert.True((await Read(generated)).GetProperty("createCharge").GetBoolean());
        var monthId = RentalGroupRules.StableId("month", groupId, "2026-11");
        var charge = Assert.Single((await Read(await client.GetAsync("/api/v1/operations/financeEntries"))).EnumerateArray(), e => RentalGroupRules.Id(e, "sourceId") == monthId);
        Assert.Equal(400, charge.GetProperty("amount").GetDecimal()); Assert.Equal("Pendente", charge.GetProperty("status").GetString()); Assert.Equal("2026-11-30", charge.GetProperty("dueDate").GetString());
        var unknown = await Setup(client, amount: null); var unknownId = Guid.Parse(unknown["id"]!.ToString());
        Assert.Equal(HttpStatusCode.OK, (await client.PostAsJsonAsync(GroupPath(unknown) + "/months", new { month = "2026-11", groupVersion = 1 })).StatusCode);
        var staffGroup = await Setup(client); var staffGroupId = Guid.Parse(staffGroup["id"]!.ToString());
        client.DefaultRequestHeaders.Authorization = Header("Operations", "projects:read", "projects:write");
        Assert.Equal(HttpStatusCode.OK, (await client.PostAsJsonAsync(GroupPath(staffGroup) + "/months", new { month = "2026-11", groupVersion = 1, createCharge = true })).StatusCode);
        await using var scope = factory.Services.CreateAsyncScope(); var db = scope.ServiceProvider.GetRequiredService<LongBeachDbContext>();
        foreach (var id in new[] { unknownId, staffGroupId })
        {
            Assert.True(await db.OperationalRecords.AnyAsync(r => r.Id == RentalGroupRules.StableId("month", id, "2026-11")));
            Assert.False(await db.OperationalRecords.AnyAsync(r => r.Id == RentalGroupRules.StableId("charge", id, "2026-11")));
        }
    }
    [PostgresFact]
    public async Task Music_preferences_preserve_legacy_omissions_allow_clear_and_keep_the_agreement()
    {
        await using var factory = Factory(); using var client = factory.CreateClient(); await Migrate(factory);
        client.DefaultRequestHeaders.Authorization = Header("Manager"); var original = await Setup(client);
        var path = $"/api/v1/operations/rentalGroups/{original["id"]}";
        var noOp = await Read(await client.PutAsJsonAsync(path, original));
        Assert.Equal(1, noOp.GetProperty("version").GetInt32()); Assert.False(noOp.TryGetProperty("musicPreferences", out _));
        var edit = original.DeepClone().AsObject(); edit["musicPreferences"] = new JsonArray("rock", "pagode");
        var saved = JsonNode.Parse((await Read(await client.PutAsJsonAsync(path, edit))).GetRawText())!.AsObject();
        Assert.Equal(2, saved["version"]!.GetValue<int>());
        var omitted = saved.DeepClone().AsObject(); omitted.Remove("musicPreferences"); omitted["name"] = "Grupo corrigido";
        saved = JsonNode.Parse((await Read(await client.PutAsJsonAsync(path, omitted))).GetRawText())!.AsObject();
        Assert.Equal(new[] { "rock", "pagode" }, saved["musicPreferences"]!.AsArray().Select(x => x!.GetValue<string>()));
        Assert.Equal(original["monthlyAmount"]!.ToJsonString(), saved["monthlyAmount"]!.ToJsonString());
        Assert.True(JsonNode.DeepEquals(original["members"], saved["members"]));
        Assert.True(JsonNode.DeepEquals(original["organizerId"], saved["organizerId"]));
        saved["musicPreferences"] = new JsonArray();
        var cleared = await client.PutAsJsonAsync(path, saved); Assert.Equal(HttpStatusCode.OK, cleared.StatusCode);
        Assert.Empty((await Read(cleared)).GetProperty("musicPreferences").EnumerateArray());
        var fetched = (await Read(await client.GetAsync("/api/v1/operations/rentalGroups"))).EnumerateArray().Single(x => RentalGroupRules.Id(x) == Guid.Parse(original["id"]!.ToString()));
        Assert.Empty(fetched.GetProperty("musicPreferences").EnumerateArray());
    }
    [PostgresFact]
    public async Task Invalid_music_cannot_change_the_group_or_advance_its_version()
    {
        await using var factory = Factory(); using var client = factory.CreateClient(); await Migrate(factory);
        client.DefaultRequestHeaders.Authorization = Header("Manager"); var original = await Setup(client);
        var path = $"/api/v1/operations/rentalGroups/{original["id"]}";
        foreach (var json in new[] { "null", "\"rock\"", "[1]", "[null]", "[\"rock\",\"rock\"]", "[\"unknown\"]" })
        {
            var invalid = original.DeepClone().AsObject(); invalid["musicPreferences"] = JsonNode.Parse(json);
            Assert.Equal(HttpStatusCode.BadRequest, (await client.PutAsJsonAsync(path, invalid)).StatusCode);
        }
        var fetched = (await Read(await client.GetAsync("/api/v1/operations/rentalGroups"))).EnumerateArray().Single(x => RentalGroupRules.Id(x) == Guid.Parse(original["id"]!.ToString()));
        Assert.Equal(1, fetched.GetProperty("version").GetInt32()); Assert.False(fetched.TryGetProperty("musicPreferences", out _));
    }
    [PostgresFact]
    public async Task Concurrent_music_edits_conflict_instead_of_overwriting_each_other()
    {
        await using var factory = Factory(); using var client = factory.CreateClient(); await Migrate(factory);
        client.DefaultRequestHeaders.Authorization = Header("Manager"); var original = await Setup(client);
        var path = $"/api/v1/operations/rentalGroups/{original["id"]}";
        var rock = original.DeepClone().AsObject(); rock["musicPreferences"] = new JsonArray("rock");
        var pagode = original.DeepClone().AsObject(); pagode["musicPreferences"] = new JsonArray("pagode");
        var writes = await Task.WhenAll(client.PutAsJsonAsync(path, rock), client.PutAsJsonAsync(path, pagode));
        Assert.Single(writes, x => x.StatusCode == HttpStatusCode.OK); Assert.Single(writes, x => x.StatusCode == HttpStatusCode.Conflict);
        var fetched = (await Read(await client.GetAsync("/api/v1/operations/rentalGroups"))).EnumerateArray().Single(x => RentalGroupRules.Id(x) == Guid.Parse(original["id"]!.ToString()));
        Assert.Equal(2, fetched.GetProperty("version").GetInt32()); Assert.Single(fetched.GetProperty("musicPreferences").EnumerateArray());
    }
    [PostgresFact]
    public async Task Reception_edits_music_without_financial_access_and_clients_or_teachers_cannot_edit_it()
    {
        await using var factory = Factory(); using var client = factory.CreateClient(); await Migrate(factory);
        client.DefaultRequestHeaders.Authorization = Header("Manager"); var original = await Setup(client);
        var path = $"/api/v1/operations/rentalGroups/{original["id"]}";
        foreach (var role in new[] { "Student", "Teacher" })
        {
            client.DefaultRequestHeaders.Authorization = Header(role);
            Assert.Equal(HttpStatusCode.Forbidden, (await client.PutAsJsonAsync(path, original)).StatusCode);
        }
        client.DefaultRequestHeaders.Authorization = Header("Operations", "projects:read", "projects:write");
        var redacted = (await Read(await client.GetAsync("/api/v1/operations/rentalGroups"))).EnumerateArray().Single(x => RentalGroupRules.Id(x) == Guid.Parse(original["id"]!.ToString()));
        var edit = JsonNode.Parse(redacted.GetRawText())!.AsObject(); edit["musicPreferences"] = new JsonArray("rock", "pop");
        Assert.Equal(HttpStatusCode.OK, (await client.PutAsJsonAsync(path, edit)).StatusCode);
        client.DefaultRequestHeaders.Authorization = Header("Manager");
        var fetched = (await Read(await client.GetAsync("/api/v1/operations/rentalGroups"))).EnumerateArray().Single(x => RentalGroupRules.Id(x) == Guid.Parse(original["id"]!.ToString()));
        Assert.Equal(400, fetched.GetProperty("monthlyAmount").GetDecimal()); Assert.Equal(100, fetched.GetProperty("extraAmount").GetDecimal());
        Assert.Equal(new[] { "rock", "pop" }, fetched.GetProperty("musicPreferences").EnumerateArray().Select(x => x.GetString()));
    }
}
