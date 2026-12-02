using System.Security.Cryptography;
using System.Text.Json;
using LongBeach.Application.Fiscal;
using LongBeach.Contracts.Fiscal;
using LongBeach.Domain.Auditing;
using LongBeach.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace LongBeach.Infrastructure.Fiscal;

/// <summary>
/// Busca na SEFAZ (Distribuição DF-e) os documentos emitidos para o CNPJ da Arena e os coloca na caixa de Notas recebidas.
/// Nunca cria compra, pagamento ou movimento de estoque: esses passos continuam explícitos no fluxo existente.
/// </summary>
public sealed class SefazDfeCollector(IServiceScopeFactory scopes, IOptions<SefazDfeOptions> options, IConfiguration config,
    IHostEnvironment host, TimeProvider time, ILogger<SefazDfeCollector> logger) : BackgroundService, ISefazDfeCollection
{
    private const int MaximumRequestsPerRun = 10;
    private const int MaximumFetchesPerRun = 5;
    private const int MaximumFetchAttempts = 5;
    private SefazDfeOptions Options => options.Value;
    private int Environment => config.GetValue("Fiscal:Environment", 1);
    private string Recipient => config["Fiscal:RecipientCnpj"] ?? "";

    protected override async Task ExecuteAsync(CancellationToken ct)
    {
        if (!Options.Enabled) return;
        try { await Task.Delay(TimeSpan.FromMinutes(1), time, ct); } catch (OperationCanceledException) { return; }
        using var timer = new PeriodicTimer(TimeSpan.FromMinutes(Math.Clamp(Options.IntervalMinutes, 61, 1440)), time);
        do
        {
            var attempted = time.GetUtcNow();
            try { await Run(null, manual: false, ct); }
            catch (Exception error) when (!ct.IsCancellationRequested)
            {
                var code = Failure(error);
                logger.LogWarning("SEFAZ DF-e collection deferred: {FailureCode}", code);
                await RecordFailure(code, attempted, ct);
            }
        } while (await timer.WaitForNextTickAsync(ct));
    }

    public async Task<SefazDfeRunResult> RunNow(Guid actor, CancellationToken ct)
    {
        try { return await Run(actor, manual: true, ct); }
        catch (Exception error) when (error is HttpRequestException or TaskCanceledException && !ct.IsCancellationRequested)
        {
            await RecordFailure(Failure(error), time.GetUtcNow(), ct);
            throw new SefazRuleException("A SEFAZ não respondeu. Tente novamente mais tarde.");
        }
        catch (SefazRuleException error) when (error.Message.StartsWith("SEFAZ_", StringComparison.Ordinal))
        {
            await RecordFailure(error.Message, time.GetUtcNow(), ct);
            throw new SefazRuleException("A SEFAZ devolveu uma resposta não aceita (" + error.Message + ").");
        }
    }

    private void RequireReady()
    {
        if (!Options.Enabled) throw new SefazRuleException("Captura de notas na SEFAZ desabilitada.");
        var problems = Options.ConfigurationProblems(Environment, Recipient, host);
        if (problems.Count > 0) throw new SefazRuleException(problems[0]);
    }

    private async Task<SefazDfeRunResult> Run(Guid? actor, bool manual, CancellationToken ct)
    {
        RequireReady();
        var (requests, stored, status, message) = await Distribute(actor, manual, ct);
        var imported = await ImportPending(ct);
        if (Options.AutoAcknowledge) await AcknowledgePending(ct);
        imported += await FetchAcknowledged(ct);
        return new(requests, stored, imported, status, message);
    }

    private async Task<(int Requests, int Stored, string Status, string Message)> Distribute(Guid? actor, bool manual, CancellationToken ct)
    {
        await using var scope = scopes.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<LongBeachDbContext>();
        var api = scope.ServiceProvider.GetRequiredService<ISefazDfeApi>();
        int env = Environment; var recipient = Recipient;
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        var lockName = $"longbeach:sefaz-dfe:{env}:{recipient}";
        var locked = await db.Database.SqlQuery<bool>($"SELECT pg_try_advisory_xact_lock(hashtextextended({lockName},0)) AS \"Value\"").SingleAsync(ct);
        if (!locked)
        {
            if (manual) throw new SefazRuleException("Outra consulta à SEFAZ está em andamento. Tente novamente em instantes.");
            return (0, 0, "", "");
        }
        var state = await ReadState(db, ct);
        var now = time.GetUtcNow();
        if (state?.NextAllowedUtc is DateTimeOffset allowed && allowed > now)
        {
            if (manual) throw new SefazRuleException("A SEFAZ só permite nova consulta a partir de " +
                allowed.ToOffset(TimeSpan.FromHours(-3)).ToString("dd/MM HH:mm") + " (horário de Brasília).");
            return (0, 0, state.LastStatus ?? "", state.LastMessage ?? "");
        }
        var last = state?.LastNsu ?? 0; var max = state?.MaxNsu ?? 0;
        var requests = 0; var stored = 0; var status = ""; var message = ""; DateTimeOffset? next = null;
        while (requests < MaximumRequestsPerRun)
        {
            var response = SefazDfeRules.ParseDistribution(await api.Distribution(SefazDfeRules.DistributionByNsu(env, Options.Uf, recipient, last), ct));
            requests++; status = response.Status; message = response.Message;
            if (SefazDfeRules.IsDisabled(response.Status)) { next = time.GetUtcNow() + SefazDfeRules.BlockedWait; break; }
            if (response.Status == "137") { last = Math.Max(last, response.LastNsu); max = Math.Max(max, response.MaxNsu); next = time.GetUtcNow() + SefazDfeRules.IdleWait; break; }
            if (response.Status != "138") throw new SefazRuleException("SEFAZ_" + response.Status);
            stored += await Store(db, response.Documents, ct);
            if (response.LastNsu <= last && response.Documents.Count == 0) throw new SefazRuleException("SEFAZ_NSU");
            last = Math.Max(last, response.LastNsu); max = Math.Max(response.MaxNsu, last);
            if (last >= max) { next = time.GetUtcNow() + SefazDfeRules.IdleWait; break; }
        }
        var finished = time.GetUtcNow();
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO fiscal_dfe_sync_state(environment,recipient_tax_id,last_nsu,max_nsu,next_allowed_utc,last_success_utc,last_attempt_utc,last_status,last_message,failure_code,failure_count)
            VALUES({(short)env},{recipient},{last},{max},{next},{finished},{finished},{status},{message},NULL,0)
            ON CONFLICT(environment,recipient_tax_id) DO UPDATE SET last_nsu=GREATEST(fiscal_dfe_sync_state.last_nsu,EXCLUDED.last_nsu),
                max_nsu=EXCLUDED.max_nsu,next_allowed_utc=EXCLUDED.next_allowed_utc,last_success_utc=EXCLUDED.last_success_utc,
                last_attempt_utc=EXCLUDED.last_attempt_utc,last_status=EXCLUDED.last_status,last_message=EXCLUDED.last_message,
                failure_code=NULL,failure_count=0
            """, ct);
        db.AuditLogs.Add(AuditLog.Create(actor, manual ? "SefazDfeRequested" : "SefazDfeCollected", "Integration", "sefaz-dfe",
            JsonSerializer.Serialize(new { Environment = env, Requests = requests, Documents = stored, LastNsu = last, MaxNsu = max, Status = status }),
            null, "LongBeachOS", "sefaz-dfe", finished));
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return (requests, stored, status, message);
    }

    private async Task<int> Store(LongBeachDbContext db, IReadOnlyList<DfeDocument> documents, CancellationToken ct)
    {
        var stored = 0; int env = Environment; var recipient = Recipient; var received = time.GetUtcNow();
        foreach (var document in documents)
        {
            var kind = SefazDfeRules.Kind(document.Schema);
            string? key = null, issuerTaxId = null, issuerName = null, situation = null, eventType = null, importError = null;
            DateTimeOffset? issued = null; decimal? total = null;
            if (document.Oversized) importError = "Documento maior que 2 MB: importe o XML manualmente.";
            else try
            {
                switch (kind)
                {
                    case "Summary":
                        var summary = SefazDfeRules.ParseSummary(document.Content);
                        (key, issuerTaxId, issuerName, issued, total) = (summary.AccessKey, summary.IssuerTaxId, summary.IssuerName, summary.IssuedAt, summary.Total);
                        situation = summary.Situation.Length == 0 ? null : summary.Situation;
                        break;
                    case "Invoice":
                        var data = InvoiceXmlReader.Read(document.Content, recipient, env);
                        (key, issuerTaxId, issuerName, issued, total, situation) = (data.AccessKey, data.SupplierTaxId, data.SupplierName, data.IssuedAt, data.Total, "1");
                        break;
                    case "EventSummary" or "Event":
                        (key, eventType) = SefazDfeRules.EventReference(document.Content);
                        break;
                }
            }
            catch (Exception e) when (e is InvoiceRuleException or SefazRuleException)
            { importError = e.Message.Length > 255 ? e.Message[..255] : e.Message; }
            if (issuerName?.Length > 160) issuerName = issuerName[..160];
            var hash = Convert.ToHexStringLower(SHA256.HashData(document.Content));
            stored += await db.Database.ExecuteSqlInterpolatedAsync($"""
                INSERT INTO fiscal_dfe_documents(id,environment,recipient_tax_id,nsu,schema_name,kind,access_key,event_type,issuer_tax_id,issuer_name,
                    issued_at,total,situation,content_sha256,content,received_at_utc,import_error)
                VALUES({Guid.NewGuid()},{(short)env},{recipient},{document.Nsu},{document.Schema},{kind},{key},{eventType},{issuerTaxId},{issuerName},
                    {issued},{total},{situation},{hash},{document.Content},{received},{importError})
                ON CONFLICT(environment,recipient_tax_id,nsu) DO NOTHING
                """, ct);
        }
        return stored;
    }

    /// <summary>Leva os XMLs completos para Notas recebidas (mesma validação e imutabilidade da importação manual).</summary>
    private async Task<int> ImportPending(CancellationToken ct)
    {
        int env = Environment; var recipient = Recipient; var imported = 0;
        List<PendingInvoice> pending;
        await using (var scope = scopes.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<LongBeachDbContext>();
            pending = await db.Database.SqlQuery<PendingInvoice>($"""
                SELECT id AS "Id",access_key AS "AccessKey",content AS "Content" FROM fiscal_dfe_documents
                WHERE environment={(short)env} AND recipient_tax_id={recipient} AND kind='Invoice'
                    AND received_invoice_id IS NULL AND import_error IS NULL
                ORDER BY nsu LIMIT 50
                """).ToListAsync(ct);
        }
        foreach (var item in pending)
        {
            await using var scope = scopes.CreateAsyncScope();
            var db = scope.ServiceProvider.GetRequiredService<LongBeachDbContext>();
            var invoices = scope.ServiceProvider.GetRequiredService<IReceivedInvoices>();
            Guid? invoiceId = null; string? error = null;
            try
            {
                var result = await invoices.Import(new InvoiceUpload((item.AccessKey ?? "nfe") + ".xml", Convert.ToBase64String(item.Content)), Guid.Empty, ct);
                invoiceId = result.Invoice.Id; if (!result.AlreadyImported) imported++;
            }
            catch (InvoiceRuleException e)
            {
                // Uma importação manual anterior da mesma chave prevalece; o documento da SEFAZ fica vinculado a ela.
                invoiceId = await db.Set<LongBeach.Domain.Fiscal.ReceivedInvoice>().Where(x => x.AccessKey == item.AccessKey).Select(x => (Guid?)x.Id).SingleOrDefaultAsync(ct);
                if (invoiceId is null) error = e.Message.Length > 255 ? e.Message[..255] : e.Message;
            }
            await db.Database.ExecuteSqlInterpolatedAsync($"""
                UPDATE fiscal_dfe_documents SET received_invoice_id={invoiceId},import_error={error} WHERE id={item.Id}
                """, ct);
        }
        await using (var scope = scopes.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<LongBeachDbContext>();
            // Resumos cuja nota completa já está na caixa (por SEFAZ ou importação manual) deixam de aparecer como pendentes.
            await db.Database.ExecuteSqlInterpolatedAsync($"""
                UPDATE fiscal_dfe_documents d SET received_invoice_id=r."Id" FROM received_invoices r
                WHERE d.environment={(short)env} AND d.recipient_tax_id={recipient} AND d.kind='Summary'
                    AND d.received_invoice_id IS NULL AND r."AccessKey"=d.access_key
                """, ct);
        }
        return imported;
    }

    private async Task AcknowledgePending(CancellationToken ct)
    {
        List<Guid> ids;
        await using (var scope = scopes.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<LongBeachDbContext>();
            ids = await db.Database.SqlQuery<Guid>($"""
                SELECT id AS "Value" FROM fiscal_dfe_documents
                WHERE environment={(short)Environment} AND recipient_tax_id={Recipient} AND kind='Summary' AND situation='1'
                    AND received_invoice_id IS NULL AND acknowledgement_status IS NULL
                ORDER BY nsu LIMIT 10
                """).ToListAsync(ct);
        }
        foreach (var id in ids)
        {
            try { await Acknowledge(id, null, fetch: false, ct); }
            catch (Exception error) when (!ct.IsCancellationRequested && error is SefazRuleException or HttpRequestException or TaskCanceledException)
            { logger.LogWarning("SEFAZ acknowledgement deferred: {FailureCode}", Failure(error)); }
        }
    }

    public Task<SefazDfeSummary> Acknowledge(Guid summaryId, Guid actor, CancellationToken ct) => Acknowledge(summaryId, (Guid?)actor, fetch: true, ct);

    private async Task<SefazDfeSummary> Acknowledge(Guid summaryId, Guid? actor, bool fetch, CancellationToken ct)
    {
        RequireReady();
        int env = Environment; var recipient = Recipient;
        await using (var scope = scopes.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<LongBeachDbContext>();
            var api = scope.ServiceProvider.GetRequiredService<ISefazDfeApi>();
            var summary = await Summary(db, summaryId, ct) ?? throw new SefazRuleException("Resumo de nota não encontrado.");
            if (summary.AcknowledgementStatus == "Registered") return summary;
            var now = time.GetUtcNow();
            var signed = api.SignEvent(SefazDfeRules.AcknowledgementEvent(env, recipient, summary.AccessKey, now));
            var result = SefazDfeRules.ParseEvent(await api.Event(SefazDfeRules.EventEnvelope(signed, now.ToUnixTimeMilliseconds() % 999_999_999_999_999), ct));
            var status = result.Registered ? "Registered" : "Failed";
            var error = result.Registered ? null : (result.Status + " " + result.Message).Trim();
            if (error?.Length > 255) error = error[..255];
            await db.Database.ExecuteSqlInterpolatedAsync($"""
                UPDATE fiscal_dfe_documents SET acknowledgement_status={status},acknowledgement_protocol={result.Protocol},
                    acknowledged_at_utc={now},acknowledgement_error={error}
                WHERE id={summaryId} AND environment={(short)env} AND recipient_tax_id={recipient}
                """, ct);
            db.AuditLogs.Add(AuditLog.Create(actor, "SefazAcknowledgementSent", "ReceivedInvoice", summary.AccessKey,
                JsonSerializer.Serialize(new { Event = "210210", result.Status, result.Registered, result.Protocol }), null, "LongBeachOS", "sefaz-dfe", now));
            await db.SaveChangesAsync(ct);
        }
        if (fetch) { await FetchByKey(summaryId, ct); await ImportPending(ct); }
        await using var read = scopes.CreateAsyncScope();
        return (await Summary(read.ServiceProvider.GetRequiredService<LongBeachDbContext>(), summaryId, ct))!;
    }

    private async Task<int> FetchAcknowledged(CancellationToken ct)
    {
        List<Guid> ids;
        var before = time.GetUtcNow().AddMinutes(-10); var lastTry = time.GetUtcNow().AddMinutes(-60);
        await using (var scope = scopes.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<LongBeachDbContext>();
            ids = await db.Database.SqlQuery<Guid>($"""
                SELECT id AS "Value" FROM fiscal_dfe_documents
                WHERE environment={(short)Environment} AND recipient_tax_id={Recipient} AND kind='Summary'
                    AND received_invoice_id IS NULL AND acknowledgement_status='Registered' AND acknowledged_at_utc<={before}
                    AND fetch_attempts<{MaximumFetchAttempts} AND (last_fetch_utc IS NULL OR last_fetch_utc<={lastTry})
                ORDER BY acknowledged_at_utc LIMIT {MaximumFetchesPerRun}
                """).ToListAsync(ct);
        }
        foreach (var id in ids)
        {
            try { await FetchByKey(id, ct); }
            catch (Exception error) when (!ct.IsCancellationRequested && error is SefazRuleException or HttpRequestException or TaskCanceledException)
            { logger.LogWarning("SEFAZ key query deferred: {FailureCode}", Failure(error)); }
        }
        return ids.Count == 0 ? 0 : await ImportPending(ct);
    }

    /// <summary>Consulta por chave (consChNFe) do XML completo de um resumo já com Ciência registrada.</summary>
    private async Task FetchByKey(Guid summaryId, CancellationToken ct)
    {
        await using var scope = scopes.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<LongBeachDbContext>();
        var api = scope.ServiceProvider.GetRequiredService<ISefazDfeApi>();
        var summary = await Summary(db, summaryId, ct);
        if (summary is null || summary.AcknowledgementStatus != "Registered") return;
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            UPDATE fiscal_dfe_documents SET fetch_attempts=fetch_attempts+1,last_fetch_utc={time.GetUtcNow()} WHERE id={summaryId}
            """, ct);
        var response = SefazDfeRules.ParseDistribution(await api.Distribution(
            SefazDfeRules.DistributionByKey(Environment, Options.Uf, Recipient, summary.AccessKey), ct));
        if (response.Status == "138") await Store(db, response.Documents, ct);
    }

    public async Task<SefazDfeStatus> Status(CancellationToken ct)
    {
        await using var scope = scopes.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<LongBeachDbContext>();
        var state = await ReadState(db, ct);
        var awaiting = await db.Database.SqlQuery<SummaryRow>($"""
            SELECT id AS "Id",access_key AS "AccessKey",issuer_tax_id AS "IssuerTaxId",issuer_name AS "IssuerName",issued_at AS "IssuedAt",
                total AS "Total",situation AS "Situation",acknowledgement_status AS "AcknowledgementStatus",
                acknowledged_at_utc AS "AcknowledgedAt",acknowledgement_error AS "AcknowledgementError"
            FROM fiscal_dfe_documents
            WHERE environment={(short)Environment} AND recipient_tax_id={Recipient} AND kind='Summary' AND received_invoice_id IS NULL
            ORDER BY issued_at DESC NULLS LAST, nsu DESC LIMIT 50
            """).ToListAsync(ct);
        return new(Options.Enabled, Options.AutoAcknowledge, Environment, state?.LastNsu ?? 0, state?.MaxNsu ?? 0, state?.NextAllowedUtc,
            state?.LastSuccessUtc, state?.LastAttemptUtc, state?.LastStatus, state?.LastMessage, state?.FailureCode, state?.FailureCount ?? 0,
            awaiting.Select(ToSummary).ToList());
    }

    private async Task RecordFailure(string code, DateTimeOffset attempted, CancellationToken ct)
    {
        try
        {
            await using var scope = scopes.CreateAsyncScope();
            var db = scope.ServiceProvider.GetRequiredService<LongBeachDbContext>();
            var failures = (await ReadState(db, ct))?.FailureCount ?? 0;
            var wait = TimeSpan.FromMinutes(Math.Min(360, 61 * Math.Pow(2, Math.Min(failures, 3))));
            var next = attempted + wait;
            await db.Database.ExecuteSqlInterpolatedAsync($"""
                INSERT INTO fiscal_dfe_sync_state(environment,recipient_tax_id,next_allowed_utc,last_attempt_utc,failure_code,failure_count)
                VALUES({(short)Environment},{Recipient},{next},{attempted},{code},1)
                ON CONFLICT(environment,recipient_tax_id) DO UPDATE SET last_attempt_utc=EXCLUDED.last_attempt_utc,failure_code=EXCLUDED.failure_code,
                    failure_count=fiscal_dfe_sync_state.failure_count+1,
                    next_allowed_utc=GREATEST(fiscal_dfe_sync_state.next_allowed_utc,EXCLUDED.next_allowed_utc)
                """, ct);
        }
        catch (Exception) when (!ct.IsCancellationRequested)
        { logger.LogWarning("SEFAZ DF-e failure status unavailable; collection will retry."); }
    }

    private Task<State?> ReadState(LongBeachDbContext db, CancellationToken ct) => db.Database.SqlQuery<State>($"""
        SELECT last_nsu AS "LastNsu",max_nsu AS "MaxNsu",next_allowed_utc AS "NextAllowedUtc",last_success_utc AS "LastSuccessUtc",
            last_attempt_utc AS "LastAttemptUtc",last_status AS "LastStatus",last_message AS "LastMessage",
            failure_code AS "FailureCode",failure_count AS "FailureCount"
        FROM fiscal_dfe_sync_state WHERE environment={(short)Environment} AND recipient_tax_id={Recipient}
        """).SingleOrDefaultAsync(ct);

    private async Task<SefazDfeSummary?> Summary(LongBeachDbContext db, Guid id, CancellationToken ct)
    {
        var row = await db.Database.SqlQuery<SummaryRow>($"""
            SELECT id AS "Id",access_key AS "AccessKey",issuer_tax_id AS "IssuerTaxId",issuer_name AS "IssuerName",issued_at AS "IssuedAt",
                total AS "Total",situation AS "Situation",acknowledgement_status AS "AcknowledgementStatus",
                acknowledged_at_utc AS "AcknowledgedAt",acknowledgement_error AS "AcknowledgementError"
            FROM fiscal_dfe_documents
            WHERE id={id} AND environment={(short)Environment} AND recipient_tax_id={Recipient} AND kind='Summary' AND access_key IS NOT NULL
            """).SingleOrDefaultAsync(ct);
        return row is null ? null : ToSummary(row);
    }

    private static SefazDfeSummary ToSummary(SummaryRow row) => new(row.Id, row.AccessKey ?? "", row.IssuerTaxId ?? "", row.IssuerName ?? "",
        row.IssuedAt, row.Total, row.Situation switch { "1" => "Autorizada", "2" => "Denegada", "3" => "Cancelada", _ => "Não informada" },
        row.AcknowledgementStatus, row.AcknowledgedAt, row.AcknowledgementError);

    public static string Failure(Exception error) => error switch
    {
        SefazRuleException rule when rule.Message.StartsWith("SEFAZ_", StringComparison.Ordinal) => rule.Message,
        HttpRequestException request when request.StatusCode.HasValue => "SEFAZ_HTTP_" + (int)request.StatusCode.Value,
        HttpRequestException => "SEFAZ_NETWORK",
        OperationCanceledException => "SEFAZ_TIMEOUT",
        SefazRuleException => "SEFAZ_CONFIGURATION",
        _ => "SEFAZ_INTERNAL"
    };

    private sealed record State(long LastNsu, long MaxNsu, DateTimeOffset? NextAllowedUtc, DateTimeOffset? LastSuccessUtc, DateTimeOffset? LastAttemptUtc,
        string? LastStatus, string? LastMessage, string? FailureCode, int FailureCount);
    private sealed record PendingInvoice(Guid Id, string? AccessKey, byte[] Content);
    private sealed record SummaryRow(Guid Id, string? AccessKey, string? IssuerTaxId, string? IssuerName, DateTimeOffset? IssuedAt, decimal? Total,
        string? Situation, string? AcknowledgementStatus, DateTimeOffset? AcknowledgedAt, string? AcknowledgementError);
}
