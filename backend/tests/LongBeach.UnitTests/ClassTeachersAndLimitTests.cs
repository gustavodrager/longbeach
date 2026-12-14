using System.Text.Json;
using LongBeach.Application.Operations;

namespace LongBeach.UnitTests;

public sealed class ClassTeachersAndLimitTests
{
    private static readonly Guid Court = Guid.Parse("00000000-0000-4000-8000-000000000001");
    private static readonly Guid Class = Guid.Parse("00000000-0000-4000-8000-000000000002");
    private static readonly Guid First = Guid.Parse("00000000-0000-4000-8000-000000000004");
    private static readonly Guid Second = Guid.Parse("00000000-0000-4000-8000-000000000005");
    private static readonly DateOnly Today = new(2026, 10, 4);
    private static JsonElement Json(object value) => JsonSerializer.SerializeToElement(value);
    private static object Lesson(Guid? second = null, decimal? limit = 4) => new { id = Class, name = "Turma", courtId = Court, weekDay = 1, startTime = "18:00", endTime = "19:00", status = "Ativa", teacherId = First, secondTeacherId = second?.ToString() ?? "", capacity = 8, studentLimit = limit, studentIds = Array.Empty<Guid>() };
    private static object Enrollment(Guid id, Guid student) => new { id, name = "Aluno", studentId = student, classId = Class, startDate = "2026-10-05", status = "Ativa", monthlyAmount = 180 };

    private static Dictionary<string, JsonElement[]> Records(int enrolled = 0, decimal? limit = 4)
    {
        var students = Enumerable.Range(1, 6).Select(i => new Guid(i, 0, 0, new byte[8])).ToArray();
        return new()
        {
            ["courts"] = [Json(new { id = Court, name = "Quadra 1", status = "Disponível", openingTime = "06:00", closingTime = "23:00" })],
            ["team"] = [Json(new { id = First, name = "João", status = "Ativo" }), Json(new { id = Second, name = "Enzo", status = "Ativo" })],
            ["students"] = students.Select(x => Json(new { id = x, name = "Aluno" })).ToArray(),
            ["classes"] = [Json(Lesson(Second, limit))],
            ["enrollments"] = students.Take(enrolled).Select((x, i) => Json(Enrollment(new Guid(100 + i, 0, 0, new byte[8]), x))).ToArray(),
        };
    }

    [Fact]
    public void A_second_teacher_must_be_someone_else_from_the_team()
    {
        Assert.Null(OperationalValidation.Validate("classes", Class, Json(Lesson(Second)), Records(), Today));
        Assert.Null(OperationalValidation.Validate("classes", Class, Json(Lesson()), Records(), Today));
        Assert.NotNull(OperationalValidation.Validate("classes", Class, Json(Lesson(First)), Records(), Today));
        Assert.NotNull(OperationalValidation.Validate("classes", Class, Json(Lesson(Guid.NewGuid())), Records(), Today));
    }

    [Fact]
    public void Both_teachers_are_busy_during_the_class()
    {
        var records = Records();
        var id = Guid.NewGuid();
        var lesson = Json(new { id, name = "Avulsa", courtId = Court, date = "2026-10-05", startTime = "18:00", endTime = "19:00", status = "Confirmada", activityKind = "SingleLesson", teacherId = Second, customerId = Guid.NewGuid(), amount = 0 });
        records["courts"] = [Json(new { id = Court, name = "Quadra 1", status = "Disponível", openingTime = "06:00", closingTime = "23:00" })];
        Assert.NotNull(OperationalValidation.Validate("reservations", id, lesson, records, Today));
        Assert.True(OperationalValidation.Teaches(Json(Lesson(Second)), Second));
        Assert.False(OperationalValidation.Teaches(Json(Lesson()), Second));
    }

    [Fact]
    public void A_full_class_takes_nobody_else_but_still_saves_those_already_in_it()
    {
        var id = Guid.NewGuid();
        var records = Records(enrolled: 4);
        var outsider = new Guid(6, 0, 0, new byte[8]);
        Assert.Equal("Esta turma já está completa, com o limite de 4 alunos.", OperationalValidation.Validate("enrollments", id, Json(Enrollment(id, outsider)), records, Today));
        var existing = new Guid(100, 0, 0, new byte[8]);
        Assert.Null(OperationalValidation.Validate("enrollments", existing, Json(Enrollment(existing, new Guid(1, 0, 0, new byte[8]))), records, Today));
        Assert.Null(OperationalValidation.Validate("enrollments", id, Json(Enrollment(id, outsider)), Records(enrolled: 3), Today));
    }

    [Fact]
    public void Without_a_limit_the_legacy_capacity_does_not_block_anyone()
    {
        var id = Guid.NewGuid();
        var records = Records(enrolled: 5, limit: null);
        records["classes"] = [Json(new { id = Class, name = "Turma", capacity = 1 })];
        Assert.Null(OperationalValidation.Validate("enrollments", id, Json(Enrollment(id, new Guid(6, 0, 0, new byte[8]))), records, Today));
    }

    [Theory]
    [InlineData(4, true)]
    [InlineData(2, false)]
    [InlineData(0, false)]
    [InlineData(51, false)]
    [InlineData(4.5, false)]
    public void The_limit_is_a_whole_number_not_below_who_is_enrolled(double limit, bool valid) =>
        Assert.Equal(valid, OperationalValidation.Validate("classes", Class, Json(Lesson(Second, (decimal)limit)), Records(enrolled: 3), Today) is null);
}
