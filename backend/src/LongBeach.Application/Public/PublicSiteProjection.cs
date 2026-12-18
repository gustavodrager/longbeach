using System.Text.Json;
using LongBeach.Application.Operations;
using LongBeach.Contracts.Operations;
using LongBeach.Contracts.Public;

namespace LongBeach.Application.Public;

/// <summary>
/// Reduz os registros internos ao que o site público pode mostrar. Funções puras: a regra de
/// privacidade fica aqui e é testada sem banco. Nada que identifique pessoas sai por estas funções.
/// </summary>
public static class PublicSiteProjection
{
    public const int MaximumAgendaDays = 14;
    private const string Free = "free", Class = "class", Reserved = "reserved", Blocked = "blocked";

    public static PublicAgendaResponse Agenda(DateTimeOffset now, int days, IReadOnlyDictionary<string, JsonElement[]> records)
    {
        var today = ArenaClock.Today(now);
        var count = Math.Clamp(days, 1, MaximumAgendaDays);
        records = WithPendingRentalGroups(records, today, count);
        var minuteNow = MinuteOfDay(now);
        var courts = (records.TryGetValue("courts", out var rows) ? rows : [])
            .Select(row => (Id: OperationalValidation.Text(row, "id"), Name: OperationalValidation.Text(row, "name"), Sport: OperationalValidation.Text(row, "sport"), Rental: Rental(row))).ToDictionary(c => c.Id);
        var result = new List<PublicAgendaDay>();
        for (var offset = 0; offset < count; offset++)
        {
            var date = today.AddDays(offset);
            var schedule = CourtScheduleQuery.Build(date, now, records, includeClassIds: false);
            var rowsOfDay = new List<PublicCourtAgenda>();
            foreach (var court in schedule.Courts)
            {
                if (!courts.TryGetValue(court.CourtId.ToString(), out var identity) || identity.Name.Length == 0) continue;
                var clip = offset == 0 ? RoundUpToQuarter(minuteNow) : 0;
                var status = court.ClosedForMaintenance ? "maintenance" : court.SchedulePending ? "pending" : "open";
                rowsOfDay.Add(new(identity.Name, identity.Sport, status, court.OpeningTime, court.ClosingTime,
                    status == "open" ? Segments(court, clip) : [], identity.Rental));
            }
            result.Add(new(date.ToString("yyyy-MM-dd"), rowsOfDay.OrderBy(c => c.Name, StringComparer.CurrentCultureIgnoreCase).ToArray()));
        }
        return new(now, today.ToString("yyyy-MM-dd"), result);
    }

    /// <summary>
    /// Os encontros de mensalistas só viram reservas quando a gestão gera o mês. Até lá o horário fixo
    /// do grupo ativo precisa aparecer como reservado; senão o site ofereceria como livre um horário que já tem dono.
    /// Encontro já existente (mesmo cancelado) não é duplicado: cancelar libera o horário.
    /// Depois que a gestão gera o mês, as reservas geradas são a fonte: um encontro movido para outro dia
    /// ou excluído libera o horário original, em vez de voltar a aparecer como reservado.
    /// </summary>
    internal static IReadOnlyDictionary<string, JsonElement[]> WithPendingRentalGroups(IReadOnlyDictionary<string, JsonElement[]> records, DateOnly from, int days)
    {
        if (!records.TryGetValue("rentalGroups", out var groups) || groups.Length == 0) return records;
        var existing = (records.TryGetValue("reservations", out var reservations) ? reservations : [])
            .Select(r => (Group: OperationalValidation.Text(r, "rentalGroupId"), Date: OperationalValidation.Text(r, "date"))).Where(r => r.Group.Length > 0).ToHashSet();
        var generated = (records.TryGetValue("rentalMonths", out var months) ? months : [])
            .Select(m => (Group: OperationalValidation.Text(m, "rentalGroupId"), Month: OperationalValidation.Text(m, "month"))).Where(m => m.Group.Length > 0).ToHashSet();
        var added = new List<JsonElement>();
        foreach (var group in groups)
        {
            if (OperationalValidation.Text(group, "status") != "Ativo" || !group.TryGetProperty("weekDay", out var weekDay) || !weekDay.TryGetInt32(out var weekday)) continue;
            var id = OperationalValidation.Text(group, "id");
            var begins = DateOnly.TryParseExact(OperationalValidation.Text(group, "startDate"), "yyyy-MM-dd", out var b) ? b : DateOnly.MinValue;
            var ends = DateOnly.TryParseExact(OperationalValidation.Text(group, "endDate"), "yyyy-MM-dd", out var e) ? e : DateOnly.MaxValue;
            for (var offset = 0; offset < days; offset++)
            {
                var date = from.AddDays(offset);
                if ((int)date.DayOfWeek != weekday || date < begins || date > ends || existing.Contains((id, date.ToString("yyyy-MM-dd"))) || generated.Contains((id, date.ToString("yyyy-MM")))) continue;
                added.Add(JsonSerializer.SerializeToElement(new
                {
                    id = Guid.NewGuid(), courtId = OperationalValidation.Text(group, "courtId"), date = date.ToString("yyyy-MM-dd"),
                    startTime = OperationalValidation.Text(group, "startTime"), endTime = OperationalValidation.Text(group, "endTime"), status = "Confirmada"
                }));
            }
        }
        if (added.Count == 0) return records;
        var merged = new Dictionary<string, JsonElement[]>(records) { ["reservations"] = (records.TryGetValue("reservations", out var current) ? current : []).Concat(added).ToArray() };
        return merged;
    }

    private static decimal? Amount(JsonElement row, string field) => row.TryGetProperty(field, out var v) && v.ValueKind == JsonValueKind.Number && v.TryGetDecimal(out var n) && n > 0 ? n : null;

    /// <summary>Somente os quatro valores de locação do cadastro; o pacote só vale se vier com valor e duração.</summary>
    internal static PublicRental? Rental(JsonElement court)
    {
        var hourly = Amount(court, "hourlyRentalAmount");
        var package = Amount(court, "weekendPackageAmount");
        var hours = Amount(court, "weekendPackageHours") is { } h && h == decimal.Truncate(h) && h <= 24 ? (int)h : (int?)null;
        var checkout = OperationalValidation.Text(court, "weekendPackageLatestEndTime");
        var validCheckout = CourtHours.TryMinute(checkout, true, out _) ? checkout : null;
        if (package is null || hours is null) { package = null; hours = null; validCheckout = null; }
        return hourly is null && package is null ? null : new(hourly, package, hours, validCheckout);
    }

    /// <summary>Cobre o expediente sem sobras: cada trecho é livre, aula, reservado ou bloqueado, sem nomes.</summary>
    public static IReadOnlyList<PublicSegment> Segments(CourtScheduleRow court, int notBefore = 0)
    {
        if (!CourtHours.TryMinute(court.OpeningTime, false, out var open) || !CourtHours.TryMinute(court.ClosingTime, true, out var close)) return [];
        var busy = new List<(int Start, int End, string State)>();
        foreach (var block in court.Blocks)
        {
            if (!CourtHours.TryMinute(block.StartTime, false, out var start) || !CourtHours.TryMinute(block.EndTime, true, out var end)) continue;
            busy.Add((Math.Max(start, open), Math.Min(end, close), block.Source switch
            { "Bloqueio" => Blocked, "Reserva" => Reserved, _ => Class }));
        }
        busy = busy.Where(b => b.Start < b.End).ToList();
        var edges = busy.SelectMany(b => new[] { b.Start, b.End }).Append(open).Append(close).Where(m => m >= open && m <= close).Distinct().Order().ToArray();
        var segments = new List<(int Start, int End, string State)>();
        for (var i = 0; i + 1 < edges.Length; i++)
        {
            var (a, b) = (edges[i], edges[i + 1]);
            var covering = busy.Where(x => x.Start <= a && x.End >= b).Select(x => x.State).ToArray();
            var state = covering.Contains(Blocked) ? Blocked : covering.Contains(Reserved) ? Reserved : covering.Contains(Class) ? Class : Free;
            if (segments.Count > 0 && segments[^1].State == state && segments[^1].End == a) segments[^1] = (segments[^1].Start, b, state);
            else segments.Add((a, b, state));
        }
        return segments.Where(s => s.End > notBefore).Select(s => (Start: Math.Max(s.Start, notBefore), s.End, s.State))
            .Where(s => s.Start < s.End).Select(s => new PublicSegment(Time(s.Start), Time(s.End), s.State)).ToArray();
    }

    public static PublicClassesResponse Classes(DateTimeOffset now, IReadOnlyDictionary<string, JsonElement[]> records)
    {
        var today = ArenaClock.Today(now);
        JsonElement[] Rows(string kind) => records.TryGetValue(kind, out var value) ? value : [];
        var courtNames = Rows("courts").ToDictionary(c => OperationalValidation.Text(c, "id"), c => OperationalValidation.Text(c, "name"));
        var taken = Rows("enrollments").Where(e => OperationalValidation.Text(e, "status") == "Ativa")
            .GroupBy(e => OperationalValidation.Text(e, "classId")).ToDictionary(g => g.Key, g => g.Count());
        var classes = new List<PublicClass>();
        foreach (var row in Rows("classes"))
        {
            if (ClassDeletionRules.IsDeleted(row) || OperationalValidation.Text(row, "status") != "Ativa" || !OperationalValidation.ClassStartedOn(row, today)) continue;
            if (!row.TryGetProperty("weekDay", out var weekDay) || !weekDay.TryGetInt32(out var day) || day is < 0 or > 6) continue;
            var startTime = OperationalValidation.Text(row, "startTime"); var endTime = OperationalValidation.Text(row, "endTime");
            if (!CourtHours.TryMinute(startTime, false, out _) || !CourtHours.TryMinute(endTime, true, out _)) continue;
            var court = courtNames.GetValueOrDefault(OperationalValidation.Text(row, "courtId")) ?? "";
            int? limit = row.TryGetProperty("studentLimit", out var value) && value.ValueKind == JsonValueKind.Number && value.TryGetInt32(out var parsed) && parsed > 0 ? parsed : null;
            var open = limit is { } cap ? Math.Max(0, cap - taken.GetValueOrDefault(OperationalValidation.Text(row, "id"))) : (int?)null;
            // A turma de treino individual é identificada pelo nome; o nome em si nunca sai daqui.
            var personal = OperationalValidation.Text(row, "name").Contains("personal", StringComparison.OrdinalIgnoreCase);
            classes.Add(new(day, startTime, endTime, OperationalValidation.Text(row, "sport"), court, personal, open, open == 0));
        }
        return new(now, classes.OrderBy(c => c.WeekDay).ThenBy(c => c.StartTime, StringComparer.Ordinal).ThenBy(c => c.Court, StringComparer.CurrentCultureIgnoreCase).ToArray());
    }

    public static string Time(int minute) => $"{minute / 60:00}:{minute % 60:00}";
    private static int MinuteOfDay(DateTimeOffset instant) { var local = TimeZoneInfo.ConvertTime(instant, ClassDeletionRules.ArenaZone); return local.Hour * 60 + local.Minute; }
    private static int RoundUpToQuarter(int minute) => (minute + 14) / 15 * 15;
}
