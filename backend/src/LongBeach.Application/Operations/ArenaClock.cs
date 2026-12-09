namespace LongBeach.Application.Operations;

/// <summary>Data civil da Arena. Todo "hoje" de regra de negócio usa o fuso de São Paulo, nunca um deslocamento fixo.</summary>
public static class ArenaClock
{
    private static readonly TimeZoneInfo Zone = TimeZoneInfo.FindSystemTimeZoneById("America/Sao_Paulo");

    public static DateOnly Today(TimeProvider clock) => Today(clock.GetUtcNow());

    public static DateOnly Today(DateTimeOffset instant) => DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(instant, Zone).DateTime);
}
