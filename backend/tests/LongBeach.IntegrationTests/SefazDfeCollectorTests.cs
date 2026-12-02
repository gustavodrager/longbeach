using LongBeach.Application.Fiscal;
using LongBeach.Domain.Fiscal;
using LongBeach.Domain.Purchases;
using LongBeach.Infrastructure.Fiscal;
using LongBeach.Infrastructure.Persistence;
using LongBeach.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.FileProviders;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;

namespace LongBeach.IntegrationTests;

public sealed class SefazDfeCollectorTests
{
    private static string Connection => Environment.GetEnvironmentVariable("LONG_BEACH_TEST_DATABASE_URL")!;
    private static readonly IConfiguration Config = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
    { ["Fiscal:RecipientCnpj"] = InvoiceFixture.Recipient, ["Fiscal:Environment"] = "2" }).Build();
    private static int Number() => Random.Shared.Next(10000, 99999999);
    private static string Key(int number) => InvoiceXmlReader.Read(InvoiceFixture.Bytes(number), InvoiceFixture.Recipient, 2).AccessKey;

    private static async Task<(SefazDfeCollector Collector, FakeSefaz Sefaz, ServiceProvider Provider)> Start(bool autoAcknowledge = false)
    {
        var services = new ServiceCollection();
        services.AddLogging();
        services.AddSingleton(TimeProvider.System);
        services.AddSingleton(Config);
        services.AddDbContext<LongBeachDbContext>(options => options.UseNpgsql(Connection));
        services.AddScoped<IReceivedInvoices>(sp => new ReceivedInvoicesService(sp.GetRequiredService<LongBeachDbContext>(), Config));
        var sefaz = new FakeSefaz();
        services.AddSingleton<ISefazDfeApi>(sefaz);
        var provider = services.BuildServiceProvider();
        await using (var scope = provider.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<LongBeachDbContext>();
            await db.Database.MigrateAsync();
            // Cada teste começa de um cursor limpo para o CNPJ de teste no ambiente 2.
            await db.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM fiscal_dfe_documents WHERE environment=2 AND recipient_tax_id={InvoiceFixture.Recipient}");
            await db.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM fiscal_dfe_sync_state WHERE environment=2 AND recipient_tax_id={InvoiceFixture.Recipient}");
        }
        var collector = new SefazDfeCollector(provider.GetRequiredService<IServiceScopeFactory>(),
            Options.Create(new SefazDfeOptions { Enabled = true, AutoAcknowledge = autoAcknowledge, CertificatePath = "/somente-teste/a1.pfx" }),
            Config, new TestHost(), TimeProvider.System, NullLogger<SefazDfeCollector>.Instance);
        return (collector, sefaz, provider);
    }

    [PostgresFact]
    public async Task Distribution_stores_documents_imports_full_invoices_and_respects_the_sefaz_interval()
    {
        var (collector, sefaz, provider) = await Start();
        await using var _ = provider;
        var invoiceNumber = Number(); var summaryNumber = Number();
        sefaz.Distributions.Enqueue(SefazFixture.Distribution("138", 3, 3, 2,
            (1, "resNFe_v1.01.xsd", SefazFixture.Summary(Key(summaryNumber))),
            (2, "procNFe_v4.00.xsd", InvoiceFixture.Bytes(invoiceNumber)),
            (3, "resEvento_v1.01.xsd", SefazFixture.CancellationEvent(Key(summaryNumber)))));

        var result = await collector.RunNow(Guid.NewGuid(), default);
        Assert.Equal(1, result.Requests); Assert.Equal(3, result.Documents); Assert.Equal(1, result.InvoicesImported);
        Assert.Contains("<ultNSU>000000000000000</ultNSU>", sefaz.Requests[0]);

        await using (var scope = provider.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<LongBeachDbContext>();
            var invoice = await db.Set<ReceivedInvoice>().SingleAsync(x => x.AccessKey == Key(invoiceNumber));
            Assert.Equal(Guid.Empty, invoice.ImportedBy); Assert.Equal("Unclassified", invoice.Purpose); Assert.Null(invoice.PurchaseId);
            Assert.Equal(InvoiceFixture.Bytes(invoiceNumber), invoice.OriginalXml);
            Assert.False(await db.Set<Purchase>().AnyAsync(x => x.Document == invoice.AccessKey));
            await Assert.ThrowsAsync<Npgsql.PostgresException>(() => db.Database.ExecuteSqlInterpolatedAsync(
                $"UPDATE fiscal_dfe_documents SET content={new byte[] { 1 }} WHERE environment=2 AND recipient_tax_id={InvoiceFixture.Recipient} AND nsu=2"));
        }

        var status = await collector.Status(default);
        Assert.Equal(3, status.LastNsu);
        var waiting = Assert.Single(status.AwaitingXml);
        Assert.Equal(Key(summaryNumber), waiting.AccessKey); Assert.Equal("Autorizada", waiting.Situation); Assert.Equal(878.90m, waiting.Total);
        Assert.True(status.NextAllowedAt > DateTimeOffset.UtcNow.AddMinutes(59));

        var blocked = await Assert.ThrowsAsync<SefazRuleException>(() => collector.RunNow(Guid.NewGuid(), default));
        Assert.Contains("só permite nova consulta", blocked.Message);
        Assert.Single(sefaz.Requests);
    }

    [PostgresFact]
    public async Task Acknowledgement_is_sent_once_and_the_full_xml_replaces_the_summary()
    {
        var (collector, sefaz, provider) = await Start();
        await using var _ = provider;
        var number = Number(); var key = Key(number);
        sefaz.Distributions.Enqueue(SefazFixture.Distribution("138", 5, 5, 2, (5, "resNFe_v1.01.xsd", SefazFixture.Summary(key))));
        await collector.RunNow(Guid.NewGuid(), default);
        var summary = Assert.Single((await collector.Status(default)).AwaitingXml);
        sefaz.ByKey = request =>
        {
            Assert.Contains($"<consChNFe><chNFe>{key}</chNFe></consChNFe>", request);
            return SefazFixture.Distribution("138", 6, 6, 2, (6, "procNFe_v4.00.xsd", InvoiceFixture.Bytes(number)));
        };

        var acknowledged = await collector.Acknowledge(summary.Id, Guid.NewGuid(), default);
        Assert.Equal("Registered", acknowledged.AcknowledgementStatus);
        var sent = Assert.Single(sefaz.Events);
        Assert.Contains($"ID210210{key}01", sent); Assert.Contains("<tpEvento>210210</tpEvento>", sent);
        Assert.Empty((await collector.Status(default)).AwaitingXml);
        await using (var scope = provider.CreateAsyncScope())
            Assert.True(await scope.ServiceProvider.GetRequiredService<LongBeachDbContext>().Set<ReceivedInvoice>().AnyAsync(x => x.AccessKey == key));

        await collector.Acknowledge(summary.Id, Guid.NewGuid(), default);
        Assert.Single(sefaz.Events);
    }

    [PostgresFact]
    public async Task Sefaz_block_and_unexpected_status_postpone_the_next_query_without_storing_documents()
    {
        var (collector, sefaz, provider) = await Start();
        await using var _ = provider;
        sefaz.Distributions.Enqueue(SefazFixture.Distribution("656", 0, 0, 2));
        var blocked = await collector.RunNow(Guid.NewGuid(), default);
        Assert.Equal("656", blocked.Status); Assert.Equal(0, blocked.Documents);
        Assert.True((await collector.Status(default)).NextAllowedAt > DateTimeOffset.UtcNow.AddMinutes(64));

        await using (var scope = provider.CreateAsyncScope())
            await scope.ServiceProvider.GetRequiredService<LongBeachDbContext>().Database.ExecuteSqlInterpolatedAsync(
                $"UPDATE fiscal_dfe_sync_state SET next_allowed_utc=NULL WHERE environment=2 AND recipient_tax_id={InvoiceFixture.Recipient}");
        sefaz.Distributions.Enqueue(SefazFixture.Distribution("593", 0, 0, 2));
        var failure = await Assert.ThrowsAsync<SefazRuleException>(() => collector.RunNow(Guid.NewGuid(), default));
        Assert.Contains("SEFAZ_593", failure.Message);
        var status = await collector.Status(default);
        Assert.Equal("SEFAZ_593", status.FailureCode); Assert.Equal(1, status.FailureCount);
        Assert.True(status.NextAllowedAt > DateTimeOffset.UtcNow.AddMinutes(59));
        Assert.Empty(status.AwaitingXml);
    }

    [PostgresFact]
    public async Task Manual_import_of_the_same_key_prevails_and_is_linked()
    {
        var (collector, sefaz, provider) = await Start();
        await using var _ = provider;
        var number = Number(); Guid manual;
        await using (var scope = provider.CreateAsyncScope())
            manual = (await scope.ServiceProvider.GetRequiredService<IReceivedInvoices>().Import(
                new("manual.xml", Convert.ToBase64String(InvoiceFixture.Bytes(number))), Guid.NewGuid(), default)).Invoice.Id;
        sefaz.Distributions.Enqueue(SefazFixture.Distribution("138", 8, 8, 2,
            (7, "resNFe_v1.01.xsd", SefazFixture.Summary(Key(number))), (8, "procNFe_v4.00.xsd", InvoiceFixture.Bytes(number))));
        var result = await collector.RunNow(Guid.NewGuid(), default);
        Assert.Equal(0, result.InvoicesImported);
        Assert.Empty((await collector.Status(default)).AwaitingXml);
        await using var check = provider.CreateAsyncScope();
        var linked = await check.ServiceProvider.GetRequiredService<LongBeachDbContext>().Database.SqlQuery<Guid>(
            $"SELECT received_invoice_id AS \"Value\" FROM fiscal_dfe_documents WHERE environment=2 AND recipient_tax_id={InvoiceFixture.Recipient} AND nsu=8").SingleAsync();
        Assert.Equal(manual, linked);
    }

    private sealed class FakeSefaz : ISefazDfeApi
    {
        public Queue<string> Distributions { get; } = new();
        public List<string> Requests { get; } = [];
        public List<string> Events { get; } = [];
        public Func<string, string>? ByKey { get; set; }
        public Task<string> Distribution(string soapEnvelope, CancellationToken ct)
        {
            Requests.Add(soapEnvelope);
            return Task.FromResult(soapEnvelope.Contains("<consChNFe>") && ByKey is not null ? ByKey(soapEnvelope) : Distributions.Dequeue());
        }
        public Task<string> Event(string soapEnvelope, CancellationToken ct)
        { Events.Add(soapEnvelope); return Task.FromResult(SefazFixture.EventResult("128", "135")); }
        public string SignEvent(string eventXml) => eventXml;
    }

    private sealed class TestHost : IHostEnvironment
    {
        public string EnvironmentName { get; set; } = "Development";
        public string ApplicationName { get; set; } = "LongBeach.Tests";
        public string ContentRootPath { get; set; } = "/test-only";
        public IFileProvider ContentRootFileProvider { get; set; } = new NullFileProvider();
    }
}
