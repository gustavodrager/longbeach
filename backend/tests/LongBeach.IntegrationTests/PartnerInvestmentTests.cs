using System.Net;
using System.Net.Http.Json;
using LongBeach.Application.Abstractions;
using LongBeach.Application.Finance;
using LongBeach.Contracts.Finance;
using LongBeach.Infrastructure.Finance;
using LongBeach.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using static LongBeach.IntegrationTests.OperationalPostgresTests;

namespace LongBeach.IntegrationTests;

public sealed class PartnerInvestmentTests
{
    private static readonly DateOnly Today = new(2026, 10, 20);
    private static readonly TestAudit Audit = new();
    private static readonly TimeProvider Clock = new FixedClock();
    private static ExpensesService Expenses(LongBeachDbContext db) => new(db, Audit, Clock);
    private static PartnerInvestmentsService Service(LongBeachDbContext db) => new(db, Expenses(db), Audit, Clock);

    [Fact]
    public async Task Only_owners_reach_partner_investments_even_with_finance_permissions()
    {
        await using var factory = new LongBeachWebApplicationFactory(); using var client = factory.CreateClient();
        var input = new PartnerInvestmentInput("Fictício", 10m, Today, Guid.NewGuid());
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync("/api/v1/partner-investments")).StatusCode);
        client.DefaultRequestHeaders.Authorization = new("Bearer", ProfileAuthorizationTests.Token(Guid.NewGuid(), ["Manager"], ["finance:read", "finance:write"]));
        Assert.Equal(HttpStatusCode.Forbidden, (await client.GetAsync("/api/v1/partner-investments")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await client.PutAsJsonAsync($"/api/v1/partner-investments/{Guid.NewGuid()}", input)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await client.PostAsJsonAsync($"/api/v1/partner-investments/from-expense/{Guid.NewGuid()}", new PartnerInvestmentConvertInput(1))).StatusCode);
    }

    [PostgresFact]
    public async Task Investment_is_idempotent_audited_and_never_becomes_a_debt_or_paid_expense()
    {
        await using var fixture = await IsolatedBarDatabase.Create(); var db = fixture.Context; var service = Service(db);
        var partner = await Expenses(db).CreatePartner(new(Guid.NewGuid(), "Sócio fictício"), default);
        var id = Guid.NewGuid(); var input = new PartnerInvestmentInput("Aporte fictício", 5000m, Today, partner.Id, "Aporte");
        var created = await service.Create(id, input, default);
        Assert.Equal("Active", created.Status); Assert.Equal(partner.Name, created.PartnerName);
        Assert.Equal(created, await service.Create(id, input, default));
        Assert.True((await Assert.ThrowsAsync<ExpenseRuleException>(() => service.Create(id, input with { Amount = 1m }, default))).Conflict);
        Assert.Equal(0m, (await Expenses(db).List(null, null, null, 1, 20, default)).Summary.OutstandingAmount);
        Assert.Equal(new ExpensePaidSummary(0m, 0), await Expenses(db).PaidSummary(Today, Today, default));
        var position = await new FinancialHistoryService(db, Audit, Clock, new ConfigurationBuilder().Build()).CurrentPosition(default);
        Assert.Equal(0, position.Payable.AmountCents); Assert.Empty(position.Entries);
        var canceled = await service.Cancel(id, new(created.Version, "Engano"), default);
        Assert.Equal("Canceled", canceled.Status); Assert.Equal(canceled, await service.Cancel(id, new(created.Version, "Engano"), default));
        Assert.Equal(1, await db.AuditLogs.CountAsync(x => x.Action == "PartnerInvestmentCreated"));
        Assert.Equal(1, await db.AuditLogs.CountAsync(x => x.Action == "PartnerInvestmentCanceled"));
    }

    [PostgresFact]
    public async Task Converting_a_reimbursement_closes_the_debt_once_and_rejects_a_started_refund()
    {
        await using var fixture = await IsolatedBarDatabase.Create(); var db = fixture.Context; var service = Service(db); var expenses = Expenses(db);
        var partner = await expenses.CreatePartner(new(Guid.NewGuid(), "Sócio fictício"), default);
        var input = new ExpenseInput("Compra fictícia", 500m, Today, PaidBy: "Partner", PartnerId: partner.Id);
        var owed = (await expenses.Create(Guid.NewGuid(), input, default)).Expense;
        await Assert.ThrowsAsync<ExpenseRuleException>(() => service.ConvertExpense(owed.Id, new(owed.Version + 1), default));
        var converted = await service.ConvertExpense(owed.Id, new(owed.Version), default);
        Assert.Equal(converted, await service.ConvertExpense(owed.Id, new(owed.Version), default));
        Assert.Equal(500m, converted.Amount); Assert.Equal(owed.Id, converted.SourceExpenseId);
        Assert.Equal(0m, (await expenses.List(null, null, null, 1, 20, default)).Summary.PartnerAmount);
        var overview = await service.Overview(default);
        Assert.Single(overview.Investments); Assert.Empty(overview.Reimbursements); Assert.Single(overview.Partners);
        var started = (await expenses.Create(Guid.NewGuid(), input, default)).Expense;
        var partial = await expenses.Pay(started.Id, new(Guid.NewGuid(), 100m, Today, started.Version), default);
        Assert.True((await Assert.ThrowsAsync<ExpenseRuleException>(() => service.ConvertExpense(started.Id, new(partial.Expense.Version), default))).Conflict);
        Assert.Equal(400m, Assert.Single((await service.Overview(default)).Reimbursements).RemainingAmount);
    }

    private sealed class FixedClock : TimeProvider { public override DateTimeOffset GetUtcNow() => new(2026, 10, 21, 2, 30, 0, TimeSpan.Zero); }
    private sealed class TestAudit : IAuditContext
    {
        public Guid? UserId { get; } = Guid.NewGuid(); public string? IpAddress => null; public string? UserAgent => "Fictional-tests"; public string CorrelationId => "investment-tests";
    }
}
