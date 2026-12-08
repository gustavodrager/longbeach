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
        var update = new PartnerRecordUpdateInput(1, "Fictício", 10m, Today, Guid.NewGuid());
        foreach (var path in new[] { $"{Guid.NewGuid()}/update", $"reimbursements/{Guid.NewGuid()}/update" })
            Assert.Equal(HttpStatusCode.Forbidden, (await client.PostAsJsonAsync("/api/v1/partner-investments/" + path, update)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await client.PostAsJsonAsync($"/api/v1/partner-investments/{Guid.NewGuid()}/to-reimbursement", new PartnerInvestmentConvertInput(1))).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await client.PostAsJsonAsync($"/api/v1/partner-investments/reimbursements/{Guid.NewGuid()}/cancel", new PartnerInvestmentCancelInput(1, "Engano"))).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await client.GetAsync($"/api/v1/partner-investments/{Guid.NewGuid()}/history")).StatusCode);
    }

    [PostgresFact]
    public async Task Investment_can_be_corrected_once_per_version_and_returned_to_a_debt_once()
    {
        await using var fixture = await IsolatedBarDatabase.Create(); var db = fixture.Context; var service = Service(db); var expenses = Expenses(db);
        var first = await expenses.CreatePartner(new(Guid.NewGuid(), "Sócio fictício"), default);
        var second = await expenses.CreatePartner(new(Guid.NewGuid(), "Outro sócio fictício"), default);
        var created = await service.Create(Guid.NewGuid(), new("Aporte fictício", 100m, Today, first.Id, "Outros"), default);
        var change = new PartnerRecordUpdateInput(created.Version, "Aporte corrigido", 150m, Today.AddDays(-1), second.Id, "Material", "Nota fictícia");
        var updated = await service.Update(created.Id, change, default);
        Assert.Equal((150m, second.Name, created.Version + 1), (updated.Amount, updated.PartnerName, updated.Version));
        Assert.Equal(updated, await service.Update(created.Id, change, default));
        Assert.True((await Assert.ThrowsAsync<ExpenseRuleException>(() => service.Update(created.Id, change with { Amount = 1m }, default))).Conflict);
        var history = await service.History(created.Id, default);
        var edit = Assert.Single(history, x => x.Action == "PartnerInvestmentUpdated");
        Assert.Contains(edit.Changes, x => x is { Field: "amount", Before: "100.00", After: "150.00" });
        Assert.Contains(edit.Changes, x => x.Field == "partner" && x.Before == first.Name && x.After == second.Name);
        Assert.Contains(edit.Changes, x => x is { Field: "description", Before: null, After: null });

        var owed = (await service.ToReimbursement(created.Id, new(updated.Version), default)).Expense;
        Assert.Equal((150m, "Partner", "Pending", second.Name), (owed.RemainingAmount, owed.PaidBy, owed.Status, owed.PartnerName));
        Assert.Equal(owed.Id, (await service.ToReimbursement(created.Id, new(updated.Version), default)).Expense.Id);
        var overview = await service.Overview(default);
        Assert.Equal(PartnerInvestmentRules.ReturnedReason, Assert.Single(overview.Investments).CancellationReason);
        Assert.Equal(owed.Id, Assert.Single(overview.Reimbursements).Id);
        Assert.Equal(150m, (await expenses.List(null, null, null, 1, 20, default)).Summary.PartnerAmount);
        var again = await service.ConvertExpense(owed.Id, new(owed.Version), default);
        Assert.Equal(150m, again.Amount); Assert.Empty((await service.Overview(default)).Reimbursements);
    }

    [PostgresFact]
    public async Task Reimbursement_is_corrected_or_canceled_only_while_nothing_was_returned()
    {
        await using var fixture = await IsolatedBarDatabase.Create(); var db = fixture.Context; var service = Service(db); var expenses = Expenses(db);
        var partner = await expenses.CreatePartner(new(Guid.NewGuid(), "Sócio fictício"), default);
        var input = new ExpenseInput("Compra fictícia", 80m, Today, PaidBy: "Partner", PartnerId: partner.Id);
        var owed = (await expenses.Create(Guid.NewGuid(), input, default)).Expense;
        var change = new PartnerRecordUpdateInput(owed.Version, "Compra corrigida", 90m, Today, partner.Id, "Material");
        var updated = await service.UpdateReimbursement(owed.Id, change, default);
        Assert.Equal((90m, 90m, "Material", "Compra corrigida"), (updated.Expense.Amount, updated.Expense.RemainingAmount, updated.Expense.Category, updated.Expense.Description));
        Assert.Equal(updated.Expense.Version, (await service.UpdateReimbursement(owed.Id, change, default)).Expense.Version);
        // Retrying the original creation still answers with the same record.
        Assert.Equal(90m, (await expenses.Create(owed.Id, input, default)).Expense.Amount);
        var cancel = new PartnerInvestmentCancelInput(updated.Expense.Version, "Era pessoal");
        var canceled = await service.CancelReimbursement(owed.Id, cancel, default);
        Assert.Equal(("Canceled", 0m, "Era pessoal"), (canceled.Expense.Status, canceled.Expense.RemainingAmount, canceled.CancellationReason));
        Assert.Equal(canceled.Expense.Version, (await service.CancelReimbursement(owed.Id, cancel, default)).Expense.Version);
        Assert.Equal(1, await db.AuditLogs.CountAsync(x => x.Action == "ExpenseCanceled"));

        var started = (await expenses.Create(Guid.NewGuid(), input, default)).Expense;
        var partial = await expenses.Pay(started.Id, new(Guid.NewGuid(), 10m, Today, started.Version), default);
        await Assert.ThrowsAsync<ExpenseRuleException>(() => service.UpdateReimbursement(started.Id, change with { Version = partial.Expense.Version }, default));
        await Assert.ThrowsAsync<ExpenseRuleException>(() => service.CancelReimbursement(started.Id, new(partial.Expense.Version, "Engano"), default));
        var payable = (await expenses.Create(Guid.NewGuid(), new ExpenseInput("Conta da empresa", 20m, Today), default)).Expense;
        await Assert.ThrowsAsync<ExpenseRuleException>(() => service.CancelReimbursement(payable.Id, new(payable.Version, "Engano"), default));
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
