namespace LongBeach.Contracts.Fiscal;

/// <summary>Situação da captura automática de documentos fiscais na SEFAZ (Distribuição DF-e).</summary>
public sealed record SefazDfeStatus(
    bool Enabled, bool AutoAcknowledge, int Environment, long LastNsu, long MaxNsu,
    DateTimeOffset? NextAllowedAt, DateTimeOffset? LastSuccessAt, DateTimeOffset? LastAttemptAt,
    string? LastStatus, string? LastMessage, string? FailureCode, int FailureCount,
    IReadOnlyList<SefazDfeSummary> AwaitingXml);

/// <summary>Resumo de NF-e emitida para a Arena cujo XML completo ainda não foi obtido.</summary>
public sealed record SefazDfeSummary(
    Guid Id, string AccessKey, string IssuerTaxId, string IssuerName, DateTimeOffset? IssuedAt, decimal? Total,
    string Situation, string? AcknowledgementStatus, DateTimeOffset? AcknowledgedAt, string? AcknowledgementError);

public sealed record SefazDfeRunResult(int Requests, int Documents, int InvoicesImported, string Status, string Message);
