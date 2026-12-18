using System.Text.Json;
using LongBeach.Application.Public;
using LongBeach.Contracts.Public;

namespace LongBeach.UnitTests;

public sealed class PublicSiteProjectionTests
{
    private static readonly Guid Court = Guid.Parse("aaaaaaaa-0000-4000-8000-000000000001");
    private static readonly Guid Lesson = Guid.Parse("bbbbbbbb-0000-4000-8000-000000000001");
    // 10:00 em São Paulo, quarta-feira 2026-12-16.
    private static readonly DateTimeOffset Now = DateTimeOffset.Parse("2026-12-16T10:00:00-03:00");

    private static JsonElement J(object value) => JsonSerializer.SerializeToElement(value);

    private static Dictionary<string, JsonElement[]> Records(params (string Kind, object[] Rows)[] extra)
    {
        var records = new Dictionary<string, JsonElement[]>
        {
            ["courts"] = [J(new { id = Court, name = "Quadra 1", sport = "Futevôlei", status = "Disponível", openingTime = "08:00", closingTime = "22:00", scheduleConfirmed = true, hourlyRentalAmount = 90m })],
            ["reservations"] = [
                J(new { id = Guid.NewGuid(), courtId = Court, date = "2026-12-16", startTime = "14:00", endTime = "15:00", status = "Confirmada", customerName = "Maria Segredo", phone = "11 99999-0000", notes = "aniversário", amount = 120m }),
                J(new { id = Guid.NewGuid(), courtId = Court, date = "2026-12-16", startTime = "18:00", endTime = "19:00", status = "Bloqueio", name = "Torneio interno" }),
                J(new { id = Guid.NewGuid(), courtId = Court, date = "2026-12-16", startTime = "20:00", endTime = "21:00", status = "Cancelada", customerName = "Cancelado" })],
            ["classes"] = [J(new { id = Lesson, name = "Turma do João Aluno", sport = "Futevôlei", courtId = Court, weekDay = 3, startTime = "19:00", endTime = "20:00", status = "Ativa", studentLimit = 6, teacherId = Guid.NewGuid(), studentIds = Array.Empty<string>() })],
            ["enrollments"] = [J(new { id = Guid.NewGuid(), classId = Lesson, studentId = Guid.NewGuid(), status = "Ativa", name = "Aluna Reservada" }), J(new { id = Guid.NewGuid(), classId = Lesson, studentId = Guid.NewGuid(), status = "Encerrada" })]
        };
        foreach (var (kind, rows) in extra) records[kind] = rows.Select(J).ToArray();
        return records;
    }

    [Fact]
    public void Agenda_covers_the_opening_hours_without_gaps_and_without_names()
    {
        var response = PublicSiteProjection.Agenda(Now, 1, Records());
        var court = Assert.Single(Assert.Single(response.Days).Courts);
        Assert.Equal("open", court.Status);
        // Hoje às 10h: a parte anterior ao horário atual não é oferecida.
        Assert.Equal(new[] { ("10:00", "14:00", "free"), ("14:00", "15:00", "reserved"), ("15:00", "18:00", "free"), ("18:00", "19:00", "blocked"), ("19:00", "20:00", "class"), ("20:00", "22:00", "free") },
            court.Segments.Select(s => (s.Start, s.End, s.State)).ToArray());
        var json = JsonSerializer.Serialize(response);
        foreach (var secret in new[] { "Maria", "99999", "aniversário", "Torneio", "João", "Aluna", "120", Court.ToString(), Lesson.ToString() }) Assert.DoesNotContain(secret, json);
    }

    [Fact]
    public void Agenda_future_days_start_at_opening_and_never_show_cancelled_bookings()
    {
        var response = PublicSiteProjection.Agenda(Now, 2, Records());
        var tomorrow = Assert.Single(response.Days[1].Courts);
        Assert.Equal("08:00", tomorrow.Segments[0].Start);
        Assert.Equal("22:00", tomorrow.Segments[^1].End);
        Assert.DoesNotContain(response.Days[0].Courts[0].Segments, s => s.Start == "20:00" && s.State != "free");
    }

    [Fact]
    public void Agenda_hides_free_time_when_the_court_schedule_is_unconfirmed_or_in_maintenance()
    {
        var pending = Records(("courts", [new { id = Court, name = "Quadra 1", sport = "Futevôlei", status = "Disponível", openingTime = "08:00", closingTime = "22:00", scheduleConfirmed = false }]));
        var maintenance = Records(("courts", [new { id = Court, name = "Quadra 1", sport = "Futevôlei", status = "Manutenção", openingTime = "08:00", closingTime = "22:00" }]));
        var pendingCourt = PublicSiteProjection.Agenda(Now, 1, pending).Days[0].Courts[0];
        var maintenanceCourt = PublicSiteProjection.Agenda(Now, 1, maintenance).Days[0].Courts[0];
        Assert.Equal("pending", pendingCourt.Status); Assert.Empty(pendingCourt.Segments);
        Assert.Equal("maintenance", maintenanceCourt.Status); Assert.Empty(maintenanceCourt.Segments);
    }

    [Theory]
    [InlineData(0, 1)]
    [InlineData(5, 5)]
    [InlineData(500, PublicSiteProjection.MaximumAgendaDays)]
    public void Agenda_range_is_bounded(int requested, int expected) =>
        Assert.Equal(expected, PublicSiteProjection.Agenda(Now, requested, Records()).Days.Count);

    [Fact]
    public void Agenda_counts_a_day_after_midnight_UTC_as_the_arena_day()
    {
        var response = PublicSiteProjection.Agenda(DateTimeOffset.Parse("2026-12-17T01:30:00+00:00"), 1, Records());
        Assert.Equal("2026-12-16", response.Today);
    }

    [Fact]
    public void Classes_show_spots_but_never_the_name_students_or_teacher()
    {
        var response = PublicSiteProjection.Classes(Now, Records());
        var lesson = Assert.Single(response.Classes);
        Assert.Equal((3, "19:00", "20:00", "Quadra 1", 5, false, false), (lesson.WeekDay, lesson.StartTime, lesson.EndTime, lesson.Court, lesson.OpenSpots, lesson.Full, lesson.Personal));
        var json = JsonSerializer.Serialize(response);
        foreach (var secret in new[] { "João", "Aluna", Lesson.ToString() }) Assert.DoesNotContain(secret, json);
    }

    [Fact]
    public void Classes_skip_deleted_paused_and_not_yet_started_and_flag_full_and_personal()
    {
        var records = Records(("classes", [
            new { id = Guid.NewGuid(), name = "Personal Ana", sport = "Futevôlei", courtId = Court, weekDay = 2, startTime = "07:00", endTime = "08:00", status = "Ativa", studentLimit = 1 },
            new { id = Guid.NewGuid(), name = "Pausada", sport = "Futevôlei", courtId = Court, weekDay = 2, startTime = "09:00", endTime = "10:00", status = "Pausada" },
            new { id = Guid.NewGuid(), name = "Excluída", sport = "Futevôlei", courtId = Court, weekDay = 2, startTime = "10:00", endTime = "11:00", status = "Encerrada", deletedAt = "2026-12-01T00:00:00Z" },
            new { id = Guid.NewGuid(), name = "Futura", sport = "Futevôlei", courtId = Court, weekDay = 2, startTime = "11:00", endTime = "12:00", status = "Ativa", startDate = "2027-01-10" },
            new { id = Guid.NewGuid(), name = "Sem limite", sport = "Futevôlei", courtId = Court, weekDay = 1, startTime = "17:00", endTime = "18:00", status = "Ativa" }]),
            ("enrollments", []));
        var classes = PublicSiteProjection.Classes(Now, records).Classes;
        Assert.Equal(new[] { "17:00", "07:00" }, classes.Select(c => c.StartTime).ToArray());
        Assert.Null(classes[0].OpenSpots); Assert.False(classes[0].Full);
        Assert.True(classes[1].Personal); Assert.Equal(1, classes[1].OpenSpots);
    }

    [Fact]
    public void A_full_class_reports_no_spots()
    {
        var id = Guid.NewGuid();
        var records = Records(("classes", [new { id, name = "Cheia", sport = "Futevôlei", courtId = Court, weekDay = 4, startTime = "19:00", endTime = "20:00", status = "Ativa", studentLimit = 1 }]),
            ("enrollments", [new { id = Guid.NewGuid(), classId = id, status = "Ativa" }]));
        var lesson = Assert.Single(PublicSiteProjection.Classes(Now, records).Classes);
        Assert.Equal(0, lesson.OpenSpots); Assert.True(lesson.Full);
    }

    [Fact]
    public void Active_rental_group_without_generated_meetings_still_blocks_its_weekly_slot_and_reveals_nothing()
    {
        var group = Guid.NewGuid();
        var records = Records(("rentalGroups", [
            new { id = group, name = "Grupo Sigiloso", status = "Ativo", courtId = Court, weekDay = 4, startTime = "21:00", endTime = "22:00", startDate = "2026-01-01", members = new[] { new { name = "Fulano", phone = "11 97777-0000" } } },
            new { id = Guid.NewGuid(), name = "Pausado", status = "Pausado", courtId = Court, weekDay = 4, startTime = "08:00", endTime = "09:00", startDate = "2026-01-01" },
            new { id = Guid.NewGuid(), name = "Encerrado", status = "Ativo", courtId = Court, weekDay = 4, startTime = "09:00", endTime = "10:00", startDate = "2026-01-01", endDate = "2026-06-30" }]));
        var response = PublicSiteProjection.Agenda(Now, 2, records);
        var thursday = Assert.Single(response.Days[1].Courts);   // 2026-12-17 é quinta
        Assert.Contains(thursday.Segments, s => s is { Start: "21:00", End: "22:00", State: "reserved" });
        Assert.Contains(thursday.Segments, s => s is { Start: "08:00", End: "21:00", State: "free" });
        var json = JsonSerializer.Serialize(response);
        foreach (var secret in new[] { "Sigiloso", "Fulano", "97777", group.ToString() }) Assert.DoesNotContain(secret, json);
    }

    [Fact]
    public void A_generated_or_cancelled_meeting_of_the_group_is_not_duplicated()
    {
        var group = Guid.NewGuid();
        var records = Records(("rentalGroups", [new { id = group, name = "G", status = "Ativo", courtId = Court, weekDay = 4, startTime = "21:00", endTime = "22:00", startDate = "2026-01-01" }]),
            ("reservations", [new { id = Guid.NewGuid(), courtId = Court, date = "2026-12-17", startTime = "21:00", endTime = "22:00", status = "Cancelada", rentalGroupId = group }]));
        var thursday = Assert.Single(PublicSiteProjection.Agenda(Now, 2, records).Days[1].Courts);
        Assert.DoesNotContain(thursday.Segments, s => s.State == "reserved");   // encontro cancelado libera o horário
    }

    [Fact]
    public void A_meeting_moved_or_deleted_after_the_month_was_generated_frees_its_original_slot()
    {
        var group = Guid.NewGuid();
        var records = Records(("rentalGroups", [new { id = group, name = "G", status = "Ativo", courtId = Court, weekDay = 4, startTime = "21:00", endTime = "22:00", startDate = "2026-01-01" }]),
            ("rentalMonths", [new { id = Guid.NewGuid(), rentalGroupId = group, month = "2026-12" }]),
            // o encontro de quinta, 17/12, foi movido para quarta, 16/12, no mesmo horário
            ("reservations", [new { id = Guid.NewGuid(), courtId = Court, date = "2026-12-16", startTime = "21:00", endTime = "22:00", status = "Confirmada", rentalGroupId = group }]));
        var days = PublicSiteProjection.Agenda(Now, 2, records).Days;
        Assert.DoesNotContain(Assert.Single(days[1].Courts).Segments, s => s.State == "reserved");
        Assert.Contains(Assert.Single(days[0].Courts).Segments, s => s is { Start: "21:00", End: "22:00", State: "reserved" });
    }

    [Fact]
    public void A_generated_month_does_not_free_the_next_month_that_is_still_pending()
    {
        var group = Guid.NewGuid();
        var lastDay = DateTimeOffset.Parse("2026-12-30T10:00:00-03:00");   // quarta; o grupo joga às sextas
        var records = Records(("rentalGroups", [new { id = group, name = "G", status = "Ativo", courtId = Court, weekDay = 5, startTime = "21:00", endTime = "22:00", startDate = "2026-01-01" }]),
            ("rentalMonths", [new { id = Guid.NewGuid(), rentalGroupId = group, month = "2026-12" }]));
        var days = PublicSiteProjection.Agenda(lastDay, 3, records).Days;   // 30/12, 31/12 e 01/01 (sexta, mês ainda não gerado)
        Assert.Equal("2027-01-01", days[2].Date);
        Assert.Contains(Assert.Single(days[2].Courts).Segments, s => s is { Start: "21:00", End: "22:00", State: "reserved" });
    }

    [Fact]
    public void Court_rental_prices_come_from_the_court_registry_and_nothing_else_of_it()
    {
        var response = PublicSiteProjection.Agenda(Now, 1, Records());
        var rental = Assert.Single(response.Days[0].Courts).Rental;
        Assert.Equal(new PublicRental(90m, null, null, null), rental);
    }

    [Fact]
    public void Weekend_package_needs_both_price_and_hours_and_a_valid_checkout()
    {
        var full = Records(("courts", [new { id = Court, name = "Q", sport = "Futevôlei", status = "Disponível", openingTime = "06:00", closingTime = "24:00", scheduleConfirmed = true, hourlyRentalAmount = 100m, weekendPackageAmount = 800m, weekendPackageHours = 8, weekendPackageLatestEndTime = "22:00" }]));
        Assert.Equal(new PublicRental(100m, 800m, 8, "22:00"), PublicSiteProjection.Agenda(Now, 1, full).Days[0].Courts[0].Rental);
        var noHours = Records(("courts", [new { id = Court, name = "Q", sport = "Futevôlei", status = "Disponível", openingTime = "06:00", closingTime = "24:00", scheduleConfirmed = true, hourlyRentalAmount = 100m, weekendPackageAmount = 800m, weekendPackageLatestEndTime = "22:00" }]));
        Assert.Equal(new PublicRental(100m, null, null, null), PublicSiteProjection.Agenda(Now, 1, noHours).Days[0].Courts[0].Rental);
        var none = Records(("courts", [new { id = Court, name = "Q", sport = "Futevôlei", status = "Disponível", openingTime = "06:00", closingTime = "24:00", scheduleConfirmed = true, hourlyRentalAmount = (decimal?)null, weekendPackageAmount = 0m }]));
        Assert.Null(PublicSiteProjection.Agenda(Now, 1, none).Days[0].Courts[0].Rental);
    }
}
