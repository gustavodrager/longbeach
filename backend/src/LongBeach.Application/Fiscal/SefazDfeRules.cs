using System.Globalization;
using System.IO.Compression;
using System.Security;
using System.Text;
using System.Xml;
using System.Xml.Linq;

namespace LongBeach.Application.Fiscal;

/// <summary>Transporte da SEFAZ: recebe e devolve somente o XML SOAP bruto. A validação fica nas regras abaixo.</summary>
public interface ISefazDfeApi
{
    Task<string> Distribution(string soapEnvelope, CancellationToken ct);
    Task<string> Event(string soapEnvelope, CancellationToken ct);
    /// <summary>Assina o evento (XMLDSig) com o certificado A1 configurado no servidor.</summary>
    string SignEvent(string eventXml);
}

public interface ISefazDfeCollection
{
    Task<LongBeach.Contracts.Fiscal.SefazDfeStatus> Status(CancellationToken ct);
    Task<LongBeach.Contracts.Fiscal.SefazDfeRunResult> RunNow(Guid actor, CancellationToken ct);
    Task<LongBeach.Contracts.Fiscal.SefazDfeSummary> Acknowledge(Guid summaryId, Guid actor, CancellationToken ct);
}

public sealed class SefazRuleException(string message) : Exception(message);

/// <summary>Documento distribuído. Oversized: maior que o limite; guardado sem conteúdo para não travar o cursor de NSU.</summary>
public sealed record DfeDocument(long Nsu, string Schema, byte[] Content, bool Oversized = false);
public sealed record DfeResponse(string Status, string Message, long LastNsu, long MaxNsu, IReadOnlyList<DfeDocument> Documents);
public sealed record DfeInvoiceSummary(string AccessKey, string IssuerTaxId, string IssuerName, DateTimeOffset? IssuedAt, decimal? Total, string Situation);
public sealed record DfeEventResult(bool Registered, string Status, string Message, string? Protocol);

/// <summary>
/// Regras do serviço NFeDistribuicaoDFe (NT 2014.002) e do evento Ciência da Operação (210210).
/// Somente leitura e montagem de XML: nenhuma chamada de rede acontece aqui.
/// </summary>
public static class SefazDfeRules
{
    public static readonly XNamespace Nfe = "http://www.portalfiscal.inf.br/nfe";
    private const string Soap = "http://www.w3.org/2003/05/soap-envelope";
    public const string DistributionAction = "http://www.portalfiscal.inf.br/nfe/wsdl/NFeDistribuicaoDFe/nfeDistDFeInteresse";
    public const string EventAction = "http://www.portalfiscal.inf.br/nfe/wsdl/NFeRecepcaoEvento4/nfeRecepcaoEvento";
    public const int MaximumResponseBytes = 8 * 1024 * 1024;
    public const int MaximumDocumentBytes = 2 * 1024 * 1024;
    /// <summary>Intervalo mínimo exigido pela SEFAZ quando não há documentos novos (rejeição 656 se desrespeitado).</summary>
    public static readonly TimeSpan IdleWait = TimeSpan.FromMinutes(61);
    public static readonly TimeSpan BlockedWait = TimeSpan.FromMinutes(65);

    public static string DistributionByNsu(int environment, string uf, string recipient, long lastNsu)
    {
        Validate(environment, uf, recipient);
        if (lastNsu is < 0 or > 999_999_999_999_999) throw new SefazRuleException("NSU inválido.");
        return Envelope(Query(environment, uf, recipient, $"<distNSU><ultNSU>{lastNsu:D15}</ultNSU></distNSU>"));
    }

    public static string DistributionByKey(int environment, string uf, string recipient, string accessKey)
    {
        Validate(environment, uf, recipient);
        if (!InvoiceXmlReader.ValidKey(accessKey)) throw new SefazRuleException("Chave de acesso inválida.");
        return Envelope(Query(environment, uf, recipient, $"<consChNFe><chNFe>{accessKey}</chNFe></consChNFe>"));
    }

    private static string Query(int environment, string uf, string recipient, string body) =>
        $"<distDFeInt xmlns=\"http://www.portalfiscal.inf.br/nfe\" versao=\"1.01\"><tpAmb>{environment}</tpAmb><cUFAutor>{uf}</cUFAutor><CNPJ>{recipient}</CNPJ>{body}</distDFeInt>";

    private static string Envelope(string message) =>
        "<?xml version=\"1.0\" encoding=\"utf-8\"?>" +
        $"<soap12:Envelope xmlns:soap12=\"{Soap}\"><soap12:Body>" +
        "<nfeDistDFeInteresse xmlns=\"http://www.portalfiscal.inf.br/nfe/wsdl/NFeDistribuicaoDFe\">" +
        $"<nfeDadosMsg>{message}</nfeDadosMsg></nfeDistDFeInteresse></soap12:Body></soap12:Envelope>";

    public static DfeResponse ParseDistribution(string soap)
    {
        var root = Load(soap);
        var result = root.Descendants(Nfe + "retDistDFeInt").SingleOrDefault() ?? throw new SefazRuleException("SEFAZ_SCHEMA");
        var status = Text(result, "cStat");
        var message = (string?)result.Element(Nfe + "xMotivo") ?? "";
        var last = Nsu(result, "ultNSU"); var max = Nsu(result, "maxNSU");
        var documents = new List<DfeDocument>();
        foreach (var zip in result.Element(Nfe + "loteDistDFeInt")?.Elements(Nfe + "docZip") ?? [])
        {
            if (!long.TryParse((string?)zip.Attribute("NSU"), NumberStyles.None, CultureInfo.InvariantCulture, out var nsu) || nsu <= 0)
                throw new SefazRuleException("SEFAZ_SCHEMA");
            var schema = ((string?)zip.Attribute("schema") ?? "").Trim();
            if (schema.Length is 0 or > 60 || schema.Any(c => !(char.IsAsciiLetterOrDigit(c) || c is '_' or '.')))
                throw new SefazRuleException("SEFAZ_SCHEMA");
            byte[] compressed;
            try { compressed = Convert.FromBase64String(zip.Value.Trim()); }
            catch (FormatException) { throw new SefazRuleException("SEFAZ_SCHEMA"); }
            // Um documento grande demais não pode impedir o avanço do NSU para os demais.
            var content = Gunzip(compressed);
            documents.Add(content is null ? new(nsu, schema, [], Oversized: true) : new(nsu, schema, content));
        }
        if (documents.Select(d => d.Nsu).Distinct().Count() != documents.Count) throw new SefazRuleException("SEFAZ_SCHEMA");
        return new(status, message.Length > 255 ? message[..255] : message, last, max, documents);
    }

    /// <summary>Tipo do documento distribuído, pelo nome do schema informado pela SEFAZ.</summary>
    public static string Kind(string schema) => schema switch
    {
        _ when schema.StartsWith("resNFe", StringComparison.Ordinal) => "Summary",
        _ when schema.StartsWith("procNFe", StringComparison.Ordinal) => "Invoice",
        _ when schema.StartsWith("resEvento", StringComparison.Ordinal) => "EventSummary",
        _ when schema.StartsWith("procEvento", StringComparison.Ordinal) => "Event",
        _ => "Other"
    };

    public static DfeInvoiceSummary ParseSummary(byte[] content)
    {
        var root = Load(Encoding.UTF8.GetString(content));
        if (root.Name != Nfe + "resNFe") throw new SefazRuleException("SEFAZ_SUMMARY");
        var key = Text(root, "chNFe");
        if (!InvoiceXmlReader.ValidKey(key)) throw new SefazRuleException("SEFAZ_SUMMARY");
        var issuer = (string?)root.Element(Nfe + "CNPJ") ?? (string?)root.Element(Nfe + "CPF") ?? "";
        if (issuer.Length is not (11 or 14) || !issuer.All(char.IsAsciiLetterOrDigit)) throw new SefazRuleException("SEFAZ_SUMMARY");
        var name = ((string?)root.Element(Nfe + "xNome") ?? "").Trim();
        if (name.Length > 160) name = name[..160];
        DateTimeOffset? issued = DateTimeOffset.TryParse((string?)root.Element(Nfe + "dhEmi"), CultureInfo.InvariantCulture, DateTimeStyles.None, out var at) ? at.ToUniversalTime() : null;
        decimal? total = decimal.TryParse((string?)root.Element(Nfe + "vNF"), NumberStyles.AllowDecimalPoint, CultureInfo.InvariantCulture, out var value) && value is >= 0 and < 100_000_000m ? value : null;
        var situation = (string?)root.Element(Nfe + "cSitNFe") ?? "";
        if (situation is not ("1" or "2" or "3")) situation = "";
        return new(key, issuer, name, issued, total, situation);
    }

    /// <summary>Chave e tipo de um evento distribuído (resEvento/procEventoNFe), como o cancelamento 110111.</summary>
    public static (string? Key, string? Type) EventReference(byte[] content)
    {
        var root = Load(Encoding.UTF8.GetString(content));
        var key = root.Descendants(Nfe + "chNFe").Select(e => e.Value.Trim()).FirstOrDefault();
        var type = root.Descendants(Nfe + "tpEvento").Select(e => e.Value.Trim()).FirstOrDefault();
        return (key is not null && InvoiceXmlReader.ValidKey(key) ? key : null,
            type is { Length: 6 } && type.All(char.IsAsciiDigit) ? type : null);
    }

    /// <summary>XML do evento Ciência da Operação (210210), ainda sem assinatura.</summary>
    public static string AcknowledgementEvent(int environment, string recipient, string accessKey, DateTimeOffset now)
    {
        Validate(environment, "91", recipient);
        if (!InvoiceXmlReader.ValidKey(accessKey)) throw new SefazRuleException("Chave de acesso inválida.");
        var brasilia = now.ToOffset(TimeSpan.FromHours(-3)).ToString("yyyy-MM-dd'T'HH:mm:sszzz", CultureInfo.InvariantCulture);
        return $"<evento xmlns=\"http://www.portalfiscal.inf.br/nfe\" versao=\"1.00\"><infEvento Id=\"ID210210{accessKey}01\">" +
            $"<cOrgao>91</cOrgao><tpAmb>{environment}</tpAmb><CNPJ>{recipient}</CNPJ><chNFe>{accessKey}</chNFe>" +
            $"<dhEvento>{brasilia}</dhEvento><tpEvento>210210</tpEvento><nSeqEvento>1</nSeqEvento><verEvento>1.00</verEvento>" +
            "<detEvento versao=\"1.00\"><descEvento>Ciencia da Operacao</descEvento></detEvento></infEvento></evento>";
    }

    public static string EventEnvelope(string signedEvent, long batch)
    {
        if (batch is <= 0 or > 999_999_999_999_999) throw new SefazRuleException("Lote inválido.");
        var evento = signedEvent.StartsWith("<?xml", StringComparison.Ordinal) ? signedEvent[(signedEvent.IndexOf("?>", StringComparison.Ordinal) + 2)..] : signedEvent;
        return "<?xml version=\"1.0\" encoding=\"utf-8\"?>" +
            $"<soap12:Envelope xmlns:soap12=\"{Soap}\"><soap12:Body>" +
            "<nfeDadosMsg xmlns=\"http://www.portalfiscal.inf.br/nfe/wsdl/NFeRecepcaoEvento4\">" +
            $"<envEvento xmlns=\"http://www.portalfiscal.inf.br/nfe\" versao=\"1.00\"><idLote>{batch}</idLote>{evento}</envEvento>" +
            "</nfeDadosMsg></soap12:Body></soap12:Envelope>";
    }

    public static DfeEventResult ParseEvent(string soap)
    {
        var root = Load(soap);
        var batch = root.Descendants(Nfe + "retEnvEvento").SingleOrDefault() ?? throw new SefazRuleException("SEFAZ_SCHEMA");
        var batchStatus = Text(batch, "cStat");
        var info = batch.Element(Nfe + "retEvento")?.Element(Nfe + "infEvento");
        if (batchStatus != "128" || info is null)
            return new(false, batchStatus, Clip((string?)batch.Element(Nfe + "xMotivo")), null);
        var status = Text(info, "cStat");
        // 135/136: evento registrado; 573: o mesmo evento já estava registrado (repetição segura).
        var registered = status is "135" or "136" or "573";
        var protocol = Clip((string?)info.Element(Nfe + "nProt"), 20);
        return new(registered, status, Clip((string?)info.Element(Nfe + "xMotivo")), protocol.Length == 0 ? null : protocol);
    }

    public static bool IsDisabled(string status) => status == "656";

    private static void Validate(int environment, string uf, string recipient)
    {
        if (environment is not (1 or 2)) throw new SefazRuleException("Ambiente fiscal inválido.");
        if (uf.Length != 2 || !uf.All(char.IsAsciiDigit)) throw new SefazRuleException("Código da UF inválido.");
        if (recipient.Length != 14 || !recipient.All(char.IsAsciiLetterOrDigit)) throw new SefazRuleException("CNPJ da Arena inválido.");
    }

    private static byte[]? Gunzip(byte[] compressed)
    {
        try
        {
            using var input = new GZipStream(new MemoryStream(compressed), CompressionMode.Decompress);
            using var output = new MemoryStream();
            var buffer = new byte[81920]; int read;
            while ((read = input.Read(buffer, 0, buffer.Length)) > 0)
            {
                if (output.Length + read > MaximumDocumentBytes) return null;
                output.Write(buffer, 0, read);
            }
            return output.ToArray();
        }
        catch (InvalidDataException) { throw new SefazRuleException("SEFAZ_SCHEMA"); }
    }

    private static XElement Load(string xml)
    {
        if (xml.Length > MaximumResponseBytes * 2) throw new SefazRuleException("SEFAZ_SIZE");
        try
        {
            using var reader = XmlReader.Create(new StringReader(xml), new XmlReaderSettings
            { DtdProcessing = DtdProcessing.Prohibit, XmlResolver = null, MaxCharactersInDocument = MaximumResponseBytes * 2L });
            return XDocument.Load(reader).Root ?? throw new SefazRuleException("SEFAZ_SCHEMA");
        }
        catch (Exception e) when (e is XmlException or SecurityException or FormatException)
        { throw new SefazRuleException("SEFAZ_SCHEMA"); }
    }

    private static string Text(XElement e, string name)
    {
        var value = ((string?)e.Element(Nfe + name) ?? "").Trim();
        if (value.Length is 0 or > 60) throw new SefazRuleException("SEFAZ_SCHEMA");
        return value;
    }

    private static long Nsu(XElement e, string name) =>
        long.TryParse((string?)e.Element(Nfe + name), NumberStyles.None, CultureInfo.InvariantCulture, out var value) && value >= 0 ? value : 0;

    private static string Clip(string? value, int max = 255) => value is null ? "" : value.Length > max ? value[..max] : value;
}
