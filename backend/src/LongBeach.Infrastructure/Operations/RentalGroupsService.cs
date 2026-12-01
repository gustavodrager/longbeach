using System.Data;
using System.Text.Json;
using System.Text.Json.Nodes;
using LongBeach.Application.Operations;
using LongBeach.Contracts.Operations;
using LongBeach.Domain.Operations;
using LongBeach.Infrastructure.Persistence;
using LongBeach.Infrastructure.Customers;
using Microsoft.EntityFrameworkCore;
using static LongBeach.Application.Operations.RentalGroupRules;

namespace LongBeach.Infrastructure.Operations;

public sealed class RentalGroupsService(LongBeachDbContext db, TimeProvider time) : IRentalGroups
{
    private DateOnly Today => DateOnly.FromDateTime(time.GetUtcNow().UtcDateTime.AddHours(-3));
    private static JsonElement Parse(string json) => JsonSerializer.Deserialize<JsonElement>(json);
    private static Dictionary<string, JsonElement[]> Snapshot(IEnumerable<OperationalRecord> rows) => rows.GroupBy(r => r.Kind).ToDictionary(g => g.Key, g => g.Select(r => Parse(r.Payload)).ToArray());
    private static JsonElement Group(Guid id, IEnumerable<OperationalRecord> rows) => Parse(rows.SingleOrDefault(r => r.Kind == "rentalGroups" && r.Id == id)?.Payload ?? throw new RentalRuleException("Grupo mensalista não encontrado."));
    public async Task<RentalMonthPreview> Preview(Guid groupId, string month, CancellationToken ct)
    {
        var rows = await db.OperationalRecords.AsNoTracking().ToListAsync(ct);
        var group = Group(groupId, rows);
        group = Parse(await CustomerOperationalRecords.ProjectAsync(new CustomerService(db, time), "rentalGroups", groupId, group.GetRawText(), ct));
        return Build(group, month, rows);
    }
    private RentalMonthPreview Build(JsonElement group, string month, IReadOnlyList<OperationalRecord> records)
    {
        if (!Month(month, out var first)) throw new RentalRuleException("Informe a competência no formato ano-mês.");
        var dates = Dates(group, month); var errors = new List<string>(); var warnings = new List<string>();
        var existing = records.SingleOrDefault(r => r.Id == StableId("month", Id(group), month));
        if (existing is not null)
        {
            if (existing.Kind != "rentalMonths") throw new RentalRuleException("Identificador de competência já em uso.", true);
            var saved = Parse(existing.Payload);
            return new(Id(group), month, group.GetProperty("version").GetInt32(), saved.GetProperty("dates").EnumerateArray().Select(d => d.GetString()!).ToArray(), Money(saved, "amount"), Text(saved, "dueDate"), [], ["Este mês já foi gerado. As reservas e a cobrança existentes serão preservadas."], existing.Id);
        }
        if (Text(group, "status") != "Ativo") errors.Add("Ative o grupo antes de gerar os encontros.");
        if (dates.Length == 0) errors.Add("O acordo não possui encontros nesta competência.");
        // The monthly amount is the same with four or five meetings; legacy fifth-meeting policies are no longer applied.
        var amount = Money(group, "monthlyAmount");
        if (amount > 999_999_999) errors.Add("O total da competência ultrapassa o limite permitido.");
        if (amount is null) warnings.Add("Valor a combinar: os encontros serão gerados sem mensalidade.");
        if (dates.Length < 4) warnings.Add("Mês parcial: não há rateio automático. Confira o valor da mensalidade no financeiro.");
        if (dates.Any(d => DateOnly.ParseExact(d, "yyyy-MM-dd") < Today)) warnings.Add("Há datas passadas. A geração registra as reservas, sem afirmar presença nem pagamento.");
        var snapshot = Snapshot(records); var reservations = snapshot.GetValueOrDefault("reservations", []).ToList();
        foreach (var date in dates)
        {
            var body = JsonSerializer.SerializeToElement(Reservation(group, month, date));
            if (records.Any(r => r.Id == Id(body))) { errors.Add($"{date}: identificador já utilizado."); continue; }
            var error = OperationalValidation.Validate("reservations", Id(body), body, snapshot, Today);
            if (error is not null) errors.Add($"{date}: {error}");
            reservations.Add(body); snapshot["reservations"] = reservations.ToArray();
        }
        var due = Money(group, "dueDay") is decimal day ? new DateOnly(first.Year, first.Month, Math.Min((int)day, DateTime.DaysInMonth(first.Year, first.Month))).ToString("yyyy-MM-dd") : "";
        if (due == "") warnings.Add("Vencimento a confirmar: os encontros serão gerados sem mensalidade.");
        return new(Id(group), month, OperationalValidation.Version(group), dates, amount, due, errors.ToArray(), warnings.ToArray(), null);
    }
    public async Task<JsonElement> Generate(Guid groupId, RentalMonthInput input, CancellationToken ct)
    {
        await using var tx = await db.Database.BeginTransactionAsync(IsolationLevel.ReadCommitted, ct);
        await db.Database.ExecuteSqlRawAsync("SELECT pg_advisory_xact_lock(724031904)", ct);
        var rows = await db.OperationalRecords.ToListAsync(ct); var group = Group(groupId, rows);
        group = Parse(await CustomerOperationalRecords.ProjectAsync(new CustomerService(db, time), "rentalGroups", groupId, group.GetRawText(), ct));
        var preview = Build(group, input.Month, rows);
        if (preview.ExistingMonthId is Guid previous) return Parse(rows.Single(r => r.Id == previous).Payload);
        if (input.GroupVersion != OperationalValidation.Version(group)) throw new RentalRuleException("O acordo mudou. Atualize e revise o mês antes de confirmar.", true);
        if (preview.Errors.Length > 0) throw new RentalRuleException(string.Join(" ", preview.Errors));
        // Without a known amount and due date the meetings are still generated; the charge can be added later in Finance.
        var createCharge = input.CreateCharge && preview.Amount is > 0 && preview.DueDate != "";
        var monthId = StableId("month", groupId, input.Month);
        foreach (var date in preview.Dates)
        {
            var row = Reservation(group, input.Month, date);
            var reservationId = Id(JsonSerializer.SerializeToElement(row));
            await CustomerOperationalRecords.PrepareWriteAsync(new CustomerService(db, time), "reservations", reservationId, row, null, ct);
            db.Add(new OperationalRecord(reservationId, "reservations", Text(group, "name"), row.ToJsonString()));
        }
        var monthRow = new JsonObject { ["id"] = monthId.ToString(), ["version"] = 1, ["name"] = $"{Text(group, "name")} · {input.Month}", ["rentalGroupId"] = groupId.ToString(), ["month"] = input.Month,
            ["dates"] = JsonSerializer.SerializeToNode(preview.Dates), ["amount"] = preview.Amount, ["dueDate"] = preview.DueDate, ["createCharge"] = createCharge,
            ["groupVersion"] = input.GroupVersion, ["fifthPolicy"] = Text(group, "fifthPolicy"), ["createdAtUtc"] = time.GetUtcNow().ToString("O"),
            ["members"] = JsonSerializer.SerializeToNode(Members(group).Where(m => Text(m, "status") == "Ativo").Select(m => new { id = Id(m), name = Text(m, "name") })) };
        var record = new OperationalRecord(monthId, "rentalMonths", monthRow["name"]!.GetValue<string>(), monthRow.ToJsonString());
        db.Add(record); rows.Add(record);
        if (createCharge)
        {
            var chargeId = StableId("charge", groupId, input.Month);
            if (rows.Any(r => r.Id == chargeId)) throw new RentalRuleException("A identificação da cobrança já está em uso.", true);
            var charge = JsonSerializer.SerializeToElement(new { id = chargeId, version = 1, name = $"Mensalista · {Text(group, "name")} · {input.Month}", direction = "Receber", origin = "Locações", amount = preview.Amount,
                dueDate = preview.DueDate, status = "Pendente", paidDate = "", notes = "Mensalidade do grupo.", sourceId = monthId, sourceKind = "rentalMonths", month = input.Month });
            var error = OperationalValidation.Validate("financeEntries", chargeId, charge, Snapshot(rows), Today);
            if (error is not null) throw new RentalRuleException(error);
            db.Add(new OperationalRecord(chargeId, "financeEntries", Text(charge, "name"), charge.GetRawText()));
        }
        await db.SaveChangesAsync(ct); await tx.CommitAsync(ct); return Parse(record.Payload);
    }
}
