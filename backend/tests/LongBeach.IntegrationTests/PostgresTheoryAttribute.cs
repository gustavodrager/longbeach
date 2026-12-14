namespace LongBeach.IntegrationTests;

public sealed class PostgresTheoryAttribute : TheoryAttribute
{
    public PostgresTheoryAttribute()
    {
        if (string.IsNullOrWhiteSpace(Environment.GetEnvironmentVariable("LONG_BEACH_TEST_DATABASE_URL")))
            Skip = "PostgreSQL exclusivo de teste não configurado.";
    }
}
