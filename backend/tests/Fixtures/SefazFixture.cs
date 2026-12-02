using System.IO.Compression;
using System.Text;
namespace LongBeach.Testing;

/// <summary>Respostas fictícias da Distribuição DF-e, no formato da NT 2014.002. Nenhum dado real.</summary>
public static class SefazFixture
{
    public const string Issuer = "12345678000195";

    public static byte[] Gzip(byte[] content)
    {
        using var output = new MemoryStream();
        using (var zip = new GZipStream(output, CompressionLevel.Fastest, leaveOpen: true)) zip.Write(content);
        return output.ToArray();
    }

    public static byte[] Summary(string key, string situation = "1", string total = "878.90") => Encoding.UTF8.GetBytes(
        $"<resNFe xmlns=\"http://www.portalfiscal.inf.br/nfe\" versao=\"1.01\"><chNFe>{key}</chNFe><CNPJ>{Issuer}</CNPJ>" +
        "<xNome>Fornecedor fictício de teste</xNome><IE>111111111111</IE><dhEmi>2026-11-30T21:54:15-03:00</dhEmi><tpNF>1</tpNF>" +
        $"<vNF>{total}</vNF><digVal>dGVzdGU=</digVal><dhRecbto>2026-11-30T21:54:20-03:00</dhRecbto><nProt>135260000000001</nProt><cSitNFe>{situation}</cSitNFe></resNFe>");

    public static byte[] CancellationEvent(string key) => Encoding.UTF8.GetBytes(
        $"<resEvento xmlns=\"http://www.portalfiscal.inf.br/nfe\" versao=\"1.01\"><cOrgao>35</cOrgao><CNPJ>{Issuer}</CNPJ><chNFe>{key}</chNFe>" +
        "<dhEvento>2026-12-01T10:00:00-03:00</dhEvento><tpEvento>110111</tpEvento><nSeqEvento>1</nSeqEvento><xEvento>Cancelamento</xEvento>" +
        "<dhRecbto>2026-12-01T10:00:01-03:00</dhRecbto><nProt>135260000000002</nProt></resEvento>");

    public static string Distribution(string status, long lastNsu, long maxNsu, int environment, params (long Nsu, string Schema, byte[] Content)[] documents)
    {
        var lot = documents.Length == 0 ? "" : "<loteDistDFeInt>" + string.Concat(documents.Select(d =>
            $"<docZip NSU=\"{d.Nsu:D15}\" schema=\"{d.Schema}\">{Convert.ToBase64String(Gzip(d.Content))}</docZip>")) + "</loteDistDFeInt>";
        return "<?xml version=\"1.0\" encoding=\"utf-8\"?><soap:Envelope xmlns:soap=\"http://www.w3.org/2003/05/soap-envelope\"><soap:Body>" +
            "<nfeDistDFeInteresseResponse xmlns=\"http://www.portalfiscal.inf.br/nfe/wsdl/NFeDistribuicaoDFe\"><nfeDistDFeInteresseResult>" +
            $"<retDistDFeInt xmlns=\"http://www.portalfiscal.inf.br/nfe\" versao=\"1.01\"><tpAmb>{environment}</tpAmb><verAplic>1.7.0</verAplic>" +
            $"<cStat>{status}</cStat><xMotivo>Resposta de teste</xMotivo><dhResp>2026-12-02T10:00:00-03:00</dhResp>" +
            $"<ultNSU>{lastNsu:D15}</ultNSU><maxNSU>{maxNsu:D15}</maxNSU>{lot}</retDistDFeInt>" +
            "</nfeDistDFeInteresseResult></nfeDistDFeInteresseResponse></soap:Body></soap:Envelope>";
    }

    public static string EventResult(string batchStatus, string eventStatus, string protocol = "135260000000099") =>
        "<?xml version=\"1.0\" encoding=\"utf-8\"?><soap:Envelope xmlns:soap=\"http://www.w3.org/2003/05/soap-envelope\"><soap:Body>" +
        "<nfeResultMsg xmlns=\"http://www.portalfiscal.inf.br/nfe/wsdl/NFeRecepcaoEvento4\">" +
        $"<retEnvEvento xmlns=\"http://www.portalfiscal.inf.br/nfe\" versao=\"1.00\"><idLote>1</idLote><tpAmb>2</tpAmb><verAplic>1</verAplic><cOrgao>91</cOrgao><cStat>{batchStatus}</cStat><xMotivo>Lote de teste</xMotivo>" +
        $"<retEvento versao=\"1.00\"><infEvento><tpAmb>2</tpAmb><verAplic>1</verAplic><cOrgao>91</cOrgao><cStat>{eventStatus}</cStat><xMotivo>Evento de teste</xMotivo>" +
        $"<tpEvento>210210</tpEvento><nSeqEvento>1</nSeqEvento><nProt>{protocol}</nProt></infEvento></retEvento></retEnvEvento>" +
        "</nfeResultMsg></soap:Body></soap:Envelope>";
}
