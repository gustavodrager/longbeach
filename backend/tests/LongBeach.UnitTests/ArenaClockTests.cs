using LongBeach.Application.Operations;

namespace LongBeach.UnitTests;

public sealed class ArenaClockTests
{
    [Theory]
    [InlineData("2026-06-01T02:59:59+00:00", "2026-05-31")]
    [InlineData("2026-06-01T03:00:00+00:00", "2026-06-01")]
    [InlineData("2026-12-31T23:30:00-03:00", "2026-12-31")]
    [InlineData("2027-01-01T02:30:00+00:00", "2026-12-31")]
    public void Today_is_the_civil_date_in_Sao_Paulo(string instant, string expected) =>
        Assert.Equal(DateOnly.Parse(expected), ArenaClock.Today(DateTimeOffset.Parse(instant)));

    [Fact]
    public void Today_reads_the_injected_clock()
    {
        var clock = new FixedClock(DateTimeOffset.Parse("2026-10-10T01:00:00+00:00"));
        Assert.Equal(new DateOnly(2026, 10, 9), ArenaClock.Today(clock));
    }

    private sealed class FixedClock(DateTimeOffset now) : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => now;
    }
}
