using System.Text.Json;
using LongBeach.Application.Abstractions;
using LongBeach.Application.Finance;
using LongBeach.Contracts.Finance;
using LongBeach.Infrastructure.Finance;
using LongBeach.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
namespace LongBeach.IntegrationTests;
public sealed class FinancialHistoryPostgresTests
{
    [PostgresFact] public async Task Monthly_control_is_versioned_idempotent_audited_and_does_not_create_bank_or_finance_movements()
    {
        await using var db = Database(); await db.Database.MigrateAsync();
        const string month = "2089-07";
        await db.OperationalRecords.Where(x => x.Kind == MonthlyControlRules.Kind && x.Name == month).ExecuteDeleteAsync();
        var service = new FinancialHistoryService(db, new NullAuditContext(), new DashboardClock(), new ConfigurationBuilder().Build());
        var income = new MonthlyControlLine(Guid.NewGuid().ToString(), "Receita teste", "Receita", "Operação", "Arena", 10000, "Informado", "Conferência de teste", month);
        var expense = income with { Id=Guid.NewGuid().ToString(), Label="Despesa teste", Direction="Despesa", AmountCents=15000, Basis="Estimado", SourceMonth="2089-06" };
        var input = new MonthlyControlInput(0, [income,expense], "Sem movimentos financeiros");
        var beforeHistory = await db.Database.SqlQuery<int>($"SELECT COUNT(*)::int AS \"Value\" FROM financial_observations").SingleAsync();
        var beforeEntries = await db.OperationalRecords.CountAsync(x => x.Kind == "financeEntries");
        var first = await service.SaveMonthlyControl(month, input, default);
        Assert.Equal(1, first.Version); Assert.Equal(1,(await service.SaveMonthlyControl(month,input,default)).Version);
        var updated = input with { Lines=[income,expense with { AmountCents=14000 }] };
        await Assert.ThrowsAsync<MonthlyControlConflictException>(()=>service.SaveMonthlyControl(month,updated,default));
        Assert.Equal(2,(await service.SaveMonthlyControl(month,updated with {Version=1},default)).Version);
        Assert.Equal(2,(await service.MonthlyControl(month,default)).Control!.Version);
        Assert.True(await db.AuditLogs.AnyAsync(x=>x.Action=="MonthlyFinancialControlSaved"));
        Assert.Equal(beforeHistory,await db.Database.SqlQuery<int>($"SELECT COUNT(*)::int AS \"Value\" FROM financial_observations").SingleAsync());
        Assert.Equal(beforeEntries,await db.OperationalRecords.CountAsync(x=>x.Kind=="financeEntries"));
        await db.OperationalRecords.Where(x=>x.Kind==MonthlyControlRules.Kind && x.Name==month).ExecuteDeleteAsync();
    }
    [PostgresFact] public async Task Monthly_control_delete_requires_the_current_version_and_keeps_the_content_in_the_audit()
    {
        await using var db = Database(); await db.Database.MigrateAsync();
        const string month = "2089-08";
        await db.OperationalRecords.Where(x => x.Kind == MonthlyControlRules.Kind && x.Name == month).ExecuteDeleteAsync();
        var service = new FinancialHistoryService(db, new NullAuditContext(), new DashboardClock(), new ConfigurationBuilder().Build());
        var income = new MonthlyControlLine(Guid.NewGuid().ToString(), "Receita apagada", "Receita", "Operação", "Arena", 10000, "Informado", "Conferência de teste", month);
        var expense = income with { Id=Guid.NewGuid().ToString(), Label="Despesa apagada", Direction="Despesa", AmountCents=15000 };
        await service.SaveMonthlyControl(month, new MonthlyControlInput(0, [income,expense], "Para excluir"), default);
        var id = (await db.OperationalRecords.SingleAsync(x => x.Kind == MonthlyControlRules.Kind && x.Name == month)).Id.ToString();

        await Assert.ThrowsAsync<MonthlyControlConflictException>(() => service.DeleteMonthlyControl(month, 2, default));
        Assert.NotNull((await service.MonthlyControl(month, default)).Control);
        Assert.True(await service.DeleteMonthlyControl(month, 1, default));
        Assert.False(await service.DeleteMonthlyControl(month, 1, default));
        Assert.Null((await service.MonthlyControl(month, default)).Control);
        var audit = await db.AuditLogs.AsNoTracking().SingleAsync(x => x.Action == "MonthlyFinancialControlDeleted" && x.ResourceId == id);
        Assert.Contains("Receita apagada", audit.MetadataJson);
        Assert.Contains("Despesa apagada", audit.MetadataJson);
    }
    [PostgresFact] public async Task Dashboard_balances_read_all_monthly_rows_and_latest_bank_date_independently()
    {
        await using var db = Database(); await db.Database.MigrateAsync();
        await using var tx = await db.Database.BeginTransactionAsync();
        var hash = Guid.NewGuid().ToString("N") + Guid.NewGuid().ToString("N");
        var row = new FinancialObservation("financial-observation-v1", "BRL", "Teste!A1", "consolidado", "despesas", "Teste", "Informado", new(2090,8,1), new(2090,8,31), "month", -100, "");
        var batch = await Stage(db, hash, row);
        var rows = Enumerable.Range(1,55).Select(i => row with { SourceCell = "Teste!A" + i }).ToList();
        rows.Add(row with { SourceCell="Teste!B1", Metric="receitas-arena", AmountCents=6000 });
        rows.Add(row with { SourceCell="Teste!B2", Metric="vendas-bar-bruto", AmountCents=2000 });
        rows.Add(row with { SourceCell="Teste!C1", Series="saldos", Metric="Saldo Pagbank", Grain="snapshot", PeriodStart=new(2090,7,31), PeriodEnd=new(2090,7,31), AmountCents=13500 });
        rows.Add(row with { SourceCell="Teste!C2", Series="saldos", Metric="Saldo C6", Grain="snapshot", PeriodStart=new(2090,8,31), PeriodEnd=new(2090,8,31), AmountCents=900 });
        foreach (var item in rows) {
            var json=JsonSerializer.Serialize(item);
            await db.Database.ExecuteSqlInterpolatedAsync($"INSERT INTO financial_observations(id,batch_id,source_sha256,source_cell,series,metric,state,period_start,period_end,amount_cents,payload,created_at_utc) VALUES({Guid.NewGuid()},{batch},{hash},{item.SourceCell},{item.Series},{item.Metric},{item.State},{item.PeriodStart},{item.PeriodEnd},{item.AmountCents},{json}::jsonb,{DateTimeOffset.UtcNow})");
        }
        var service = new FinancialHistoryService(db, new NullAuditContext(), new DashboardClock(), new ConfigurationBuilder().Build());
        var result = await service.DashboardBalances(default);
        Assert.Equal(57,result.General.Records); Assert.Equal(5500,result.General.ExpenseCents); Assert.Equal(2500,result.General.AmountCents);
        Assert.Null(result.General.ExpensesByType);
        Assert.Equal(13500,result.PagBank.AmountCents); Assert.Equal(new DateOnly(2090,7,31),result.PagBank.Date);
        var barHistory=await service.Report("2090-08","consolidado","vendas-bar-bruto",1,default);
        Assert.Equal("bar",Assert.Single(barHistory.Items).BusinessUnitId);Assert.Equal("bar",Assert.Single(barHistory.Totals).BusinessUnitId);
        var genericIncome=await service.Report("2090-08","consolidado","receitas-arena",1,default);
        Assert.Null(Assert.Single(genericIncome.Items).BusinessUnitId);Assert.Null(Assert.Single(genericIncome.Totals).BusinessUnitId);
        var bankBalance=await service.Report("2090-08","saldos","Saldo C6",1,default);
        Assert.Null(Assert.Single(bankBalance.Items).BusinessUnitId);
        var review = new MonthlyControlDocument("2090-08", 1,
            [new(Guid.NewGuid().ToString(),"Receita teste","Receita","Operação","Arena",20000,"Informado","Fonte teste","2090-08"),
             new(Guid.NewGuid().ToString(),"Custo teste","Despesa","Fixa","Arena",22000,"Estimado","Referência teste","2090-07")],"Revisão",DateTimeOffset.UtcNow);
        db.OperationalRecords.Add(new LongBeach.Domain.Operations.OperationalRecord(Guid.NewGuid(),MonthlyControlRules.Kind,"2090-08",JsonSerializer.Serialize(review,new JsonSerializerOptions(JsonSerializerDefaults.Web))));
        await db.SaveChangesAsync();
        var reviewed = await service.DashboardBalances(default);
        Assert.Equal(-2000,reviewed.General.AmountCents); Assert.Equal(22000,reviewed.General.EstimatedExpenseCents);
        Assert.Equal(13500,reviewed.PagBank.AmountCents); Assert.Equal("revisado",reviewed.General.Basis);
        Assert.Equal(new MonthlyExpenseBreakdown(22000, 0, 0, 0, 0), reviewed.General.ExpensesByType);
        await tx.RollbackAsync();
    }
    [PostgresFact] public async Task Wallet_uses_latest_complete_collection_without_changing_digital_account_balance()
    {
        await using var db = Database(); await db.Database.MigrateAsync();
        await using var tx = await db.Database.BeginTransactionAsync();
        var day = new DateOnly(2090,8,31); var fetched = new DateTimeOffset(2090,9,1,8,0,0,TimeSpan.Zero);
        await db.Database.ExecuteSqlInterpolatedAsync($"INSERT INTO provider_sync_state(provider,complete_through) VALUES('pagbank-edi',{day}) ON CONFLICT(provider) DO UPDATE SET complete_through=EXCLUDED.complete_through");
        foreach (var version in new[] { 1, 2 })
        {
            var payload = JsonSerializer.Serialize(new { pagination = new { page=1,totalPages=1,totalElements=2 }, detalhes = new[] {
                new { estabelecimento=123,tipo_evento=7,data_movimentacao="2090-08-31",valor_saldo=100m },
                new { estabelecimento=123,tipo_evento=8,data_movimentacao="2090-08-31",valor_saldo=version==1?99m:12.34m } } });
            var hash = new string(version==1?'a':'b',64); var collected=fetched.AddMinutes(version);
            await db.Database.ExecuteSqlInterpolatedAsync($"INSERT INTO provider_documents(id,provider,movement,movement_date,page_number,source_sha256,payload,validated,fetched_at_utc) VALUES({Guid.NewGuid()},'pagbank-edi','balances',{day},1,{hash},{payload}::jsonb,true,{collected})");
        }
        var config = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string,string?> { ["Integrations:PagBankEdi:User"]="123" }).Build();
        var service = new FinancialHistoryService(db,new NullAuditContext(),new DashboardClock(),config);
        var result = await service.DashboardBalances(default);
        Assert.Equal(1234,result.PagBankWallet!.AmountCents); Assert.Equal(day,result.PagBankWallet.Date);
        Assert.Equal(new string('b',64),Assert.Single(result.PagBankWallet.SourceHashes));
        Assert.NotEqual(result.PagBankWallet.Date,result.PagBank.Date);
        await tx.RollbackAsync();
    }
    private sealed class DashboardClock : TimeProvider { public override DateTimeOffset GetUtcNow() => new(2090,9,1,12,0,0,TimeSpan.Zero); }
    [PostgresFact] public async Task Arena_summary_reads_all_rows_not_just_first_history_page_and_filters_month()
    {
        await using var db = Database(); await db.Database.MigrateAsync();
        await using var tx = await db.Database.BeginTransactionAsync();
        var hash = Guid.NewGuid().ToString("N") + Guid.NewGuid().ToString("N");
        var row = new FinancialObservation("financial-observation-v1", "BRL", "Teste!G2", "alunos", "valor-informado", "Aluno teste", "Pago", new(2085,8,1), new(2085,8,31), "month", 123, "{}");
        var batch = await Stage(db, hash, row);
        for (var i = 0; i < 55; i++)
        {
            var item = row with { SourceCell = "Teste!G" + (i + 2), Label = "Aluno teste " + i, State = i == 54 ? "Não Pago" : "Pago" };
            var json = JsonSerializer.Serialize(item);
            await db.Database.ExecuteSqlInterpolatedAsync($"INSERT INTO financial_observations(id,batch_id,source_sha256,source_cell,series,metric,state,period_start,period_end,amount_cents,payload,created_at_utc) VALUES({Guid.NewGuid()},{batch},{hash},{item.SourceCell},{item.Series},{item.Metric},{item.State},{item.PeriodStart},{item.PeriodEnd},{item.AmountCents},{json}::jsonb,{DateTimeOffset.UtcNow})");
        }
        var service = new FinancialHistoryService(db, new NullAuditContext(), TimeProvider.System, new ConfigurationBuilder().Build());
        var result = await service.ArenaSummary("2085-08", default);
        Assert.Equal(55, result.Students!.Records); Assert.Equal(54 * 123, result.Students.PaidAmountCents); Assert.Equal(1, result.Students.UnpaidRecords);
        Assert.Contains("2085-08", result.Months); Assert.Null(result.Lessons); Assert.Null(result.Rentals);
        Assert.Equal("2085-08", (await service.ArenaSummary(null, default)).Students!.Month);
        Assert.Null((await service.ArenaSummary("2085-09", default)).Students);
        await Assert.ThrowsAsync<FinancialRuleException>(() => service.ArenaSummary("invalid", default));
        await tx.RollbackAsync();
    }
    [PostgresFact] public async Task History_is_atomic_idempotent_audited_and_preserves_period_status()
    {
        await using var db=Database();await db.Database.MigrateAsync();
        var hash=Guid.NewGuid().ToString("N")+Guid.NewGuid().ToString("N");var metric="test-"+hash;
        var row=new FinancialObservation("financial-observation-v1","BRL","Teste!G2","alunos",metric,"Aluno teste","Não Pago",new(2045,8,1),new(2045,8,31),"month",12345,"");
        var batch=await Stage(db,hash,row);var service=new FinancialHistoryService(db,new NullAuditContext(),TimeProvider.System,new ConfigurationBuilder().Build());
        var preview=await service.Preview(batch,default);
        Assert.Equal("quadra",Assert.Single(preview.Totals).BusinessUnitId);
        await Assert.ThrowsAsync<FinancialRuleException>(()=>service.Apply(batch,"stale",default));
        Assert.Equal(0,await db.Database.SqlQuery<int>($"SELECT COUNT(*)::int AS \"Value\" FROM financial_observations WHERE source_sha256={hash}").SingleAsync());
        await service.Apply(batch,preview.ConfirmationToken,default);await service.Apply(batch,preview.ConfirmationToken,default);
        var repeatedBatch=await Stage(db,hash,row);var repeated=await service.Preview(repeatedBatch,default);Assert.Equal(0,repeated.Creates);Assert.Equal(1,repeated.Matches);
        await service.Apply(repeatedBatch,repeated.ConfirmationToken,default);
        Assert.Equal(1,await db.Database.SqlQuery<int>($"SELECT COUNT(*)::int AS \"Value\" FROM financial_observations WHERE source_sha256={hash}").SingleAsync());
        Assert.True(await db.AuditLogs.AnyAsync(x=>x.Action=="FinancialHistoryApplied"&&x.ResourceId==batch.ToString()));
        var report=await service.Report("2045-08","alunos",metric,1,default);Assert.Single(report.Items);Assert.Equal("Não Pago",report.Totals.Single().State);Assert.Equal(12345,report.Totals.Single().AmountCents);
        Assert.Equal("quadra",report.Items.Single().BusinessUnitId);Assert.Equal("quadra",report.Totals.Single().BusinessUnitId);
        Assert.Equal(row,report.Items.Single().Data);Assert.Equal(hash,report.Items.Single().SourceSha256);
        var storedPayload=await db.Database.SqlQuery<string>($"SELECT payload::text AS \"Value\" FROM financial_observations WHERE source_sha256={hash}").SingleAsync();
        using(var stored=JsonDocument.Parse(storedPayload))Assert.Equal(row,FinancialHistoryRules.Parse(stored.RootElement));
        Assert.DoesNotContain("BusinessUnitId",storedPayload);
        Assert.Equal(preview.ConfirmationToken,repeated.ConfirmationToken);
        var changed=await Stage(db,hash,row with{State="Pago"});await Assert.ThrowsAsync<FinancialRuleException>(()=>service.Preview(changed,default));
        var overlap=await Stage(db,new string('f',64),row);await Assert.ThrowsAsync<FinancialRuleException>(()=>service.Preview(overlap,default));
        Assert.Equal("NeedsReview",await db.Database.SqlQuery<string>($"SELECT status AS \"Value\" FROM import_batches WHERE id={overlap}").SingleAsync());
    }
    [PostgresFact] public async Task Edi_requires_all_feeds_all_pages_and_validated_data_before_advancing()
    {
        await using var db=Database();await db.Database.MigrateAsync();
        // Isolated provider test transaction state: only the test database is used.
        await db.Database.ExecuteSqlRawAsync("DELETE FROM provider_documents WHERE provider='pagbank-edi'; DELETE FROM provider_sync_state WHERE provider='pagbank-edi'");
        var connection=Environment.GetEnvironmentVariable("LONG_BEACH_TEST_DATABASE_URL");var services=new ServiceCollection();services.AddDbContext<LongBeachDbContext>(x=>x.UseNpgsql(connection));services.AddSingleton(TimeProvider.System);
        using var scopeProvider=services.BuildServiceProvider();var factory=new FakeFactory();
        var worker=new PagBankEdiWorker(scopeProvider.GetRequiredService<IServiceScopeFactory>(),factory,new ConfigurationBuilder().Build(),TimeProvider.System,NullLogger<PagBankEdiWorker>.Instance);
        var yesterday=DateOnly.FromDateTime(DateTime.UtcNow.AddHours(-3)).AddDays(-1);
        await Assert.ThrowsAsync<FinancialRuleException>(()=>worker.Run("123","test-only",yesterday,default));
        Assert.Equal(0,await db.Database.SqlQuery<int>($"SELECT COUNT(*)::int AS \"Value\" FROM provider_documents WHERE provider='pagbank-edi'").SingleAsync());
        factory.Validated=true;await worker.Run("123","test-only",yesterday,default);
        Assert.Equal(yesterday,await db.Database.SqlQuery<DateOnly>($"SELECT complete_through AS \"Value\" FROM provider_sync_state WHERE provider='pagbank-edi'").SingleAsync());
        Assert.Equal(5,await db.Database.SqlQuery<int>($"SELECT COUNT(*)::int AS \"Value\" FROM provider_documents WHERE provider='pagbank-edi'").SingleAsync());
        await worker.Run("123","test-only",yesterday,default);Assert.Equal(5,await db.Database.SqlQuery<int>($"SELECT COUNT(*)::int AS \"Value\" FROM provider_documents WHERE provider='pagbank-edi'").SingleAsync());
        var service=new FinancialHistoryService(db,new NullAuditContext(),TimeProvider.System,new ConfigurationBuilder().Build());var report=await service.ProviderRecords(null,1,default);Assert.Equal(5,report.Total);
        Assert.All(report.Items,item=>Assert.Null(item.BusinessUnitId));
        Assert.True(await db.AuditLogs.AnyAsync(x=>x.Action=="ProviderDocumentsCollected"));
        factory.Foreign=true;await Assert.ThrowsAsync<FinancialRuleException>(()=>worker.Run("123","test-only",yesterday,default));
        Assert.Equal(5,await db.Database.SqlQuery<int>($"SELECT COUNT(*)::int AS \"Value\" FROM provider_documents WHERE provider='pagbank-edi'").SingleAsync());
    }
    private sealed class FakeFactory:IHttpClientFactory
    {
        public bool Validated;public bool Foreign;
        public HttpClient CreateClient(string name)=>new(new Handler(this));
        private sealed class Handler(FakeFactory owner):HttpMessageHandler
        {
            protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request,CancellationToken ct)
            {
                Assert.Equal(HttpMethod.Get,request.Method);Assert.Equal("edi.api.pagbank.com.br",request.RequestUri!.Host);Assert.Equal("Basic",request.Headers.Authorization?.Scheme);
                var page=request.RequestUri.Query.Contains("pageNumber=2")?2:1;var pages=request.RequestUri.AbsolutePath.Contains("transactional")?2:1;
                var json=JsonSerializer.Serialize(new{detalhes=new[]{new{estabelecimento=owner.Foreign?"999":"123",valor_liquido=107.88}},pagination=new{page,totalPages=pages,totalElements=pages}});
                var response=new HttpResponseMessage(System.Net.HttpStatusCode.OK){Content=new StringContent(json)};response.Headers.Add("VALIDADO",owner.Validated?"true":"false");return Task.FromResult(response);
            }
        }
    }
    private static async Task<Guid> Stage(LongBeachDbContext db,string hash,FinancialObservation row)
    {
        var batch=Guid.NewGuid();var source="test-"+batch+".json";var json=JsonSerializer.Serialize(row);var external="finance:"+row.SourceCell;
        await db.Database.ExecuteSqlInterpolatedAsync($"INSERT INTO import_batches(id,source_name,source_sha256,status,row_count,created_at_utc) VALUES({batch},{source},{hash},'NeedsReview',1,{DateTimeOffset.UtcNow})");
        await db.Database.ExecuteSqlInterpolatedAsync($"INSERT INTO import_rows(id,batch_id,source_sheet,source_row,record_type,external_id,payload,review_status) VALUES({Guid.NewGuid()},{batch},'Teste',2,'reference-data',{external},{json}::jsonb,'NeedsReview')");return batch;
    }
    private static LongBeachDbContext Database()=>new(new DbContextOptionsBuilder<LongBeachDbContext>().UseNpgsql(Environment.GetEnvironmentVariable("LONG_BEACH_TEST_DATABASE_URL")).Options,TimeProvider.System);
}
