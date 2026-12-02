using Microsoft.Extensions.Hosting;

namespace LongBeach.Infrastructure.Fiscal;

/// <summary>Captura automática de NF-e emitidas para a Arena (Distribuição DF-e). Desligada por padrão.</summary>
public sealed class SefazDfeOptions
{
    public const string SectionName = "Integrations:SefazDfe";
    public bool Enabled { get; set; }
    /// <summary>Envia sozinho a Ciência da Operação (210210) para obter o XML completo das notas resumidas.</summary>
    public bool AutoAcknowledge { get; set; }
    /// <summary>Código IBGE da UF do autor da consulta (35 = SP).</summary>
    public string Uf { get; set; } = "35";
    public string CertificatePath { get; set; } = "";
    public string CertificatePassword { get; set; } = "";
    /// <summary>Opcional: arquivo PEM com as raízes ICP-Brasil, caso o sistema operacional não confie nos servidores da SEFAZ.</summary>
    public string TrustedRootsPath { get; set; } = "";
    public int TimeoutSeconds { get; set; } = 60;
    public int IntervalMinutes { get; set; } = 61;

    public IReadOnlyList<string> ConfigurationProblems(int environment, string recipient, IHostEnvironment host)
    {
        var problems = new List<string>();
        if (environment is not (1 or 2)) problems.Add("Configure o ambiente fiscal 1 (produção) ou 2 (homologação).");
        else if ((environment == 1) != host.IsProduction()) problems.Add("O ambiente fiscal deve corresponder ao ambiente da aplicação.");
        if (recipient.Length != 14 || !recipient.All(char.IsAsciiLetterOrDigit)) problems.Add("Configure o CNPJ da Arena em Fiscal:RecipientCnpj.");
        if (Uf.Length != 2 || !Uf.All(char.IsAsciiDigit)) problems.Add("Configure o código IBGE da UF (ex.: 35).");
        if (string.IsNullOrWhiteSpace(CertificatePath)) problems.Add("Configure o certificado A1 da Arena no servidor.");
        if (TimeoutSeconds is < 5 or > 180) problems.Add("O tempo limite da SEFAZ deve estar entre 5 e 180 segundos.");
        if (IntervalMinutes is < 61 or > 1440) problems.Add("O intervalo da consulta deve estar entre 61 e 1440 minutos.");
        return problems;
    }

    public static Uri DistributionAddress(int environment) => environment == 1
        ? new("https://www1.nfe.fazenda.gov.br/NFeDistribuicaoDFe/NFeDistribuicaoDFe.asmx")
        : new("https://hom1.nfe.fazenda.gov.br/NFeDistribuicaoDFe/NFeDistribuicaoDFe.asmx");

    public static Uri EventAddress(int environment) => environment == 1
        ? new("https://www.nfe.fazenda.gov.br/NFeRecepcaoEvento4/NFeRecepcaoEvento4.asmx")
        : new("https://hom1.nfe.fazenda.gov.br/NFeRecepcaoEvento4/NFeRecepcaoEvento4.asmx");
}
