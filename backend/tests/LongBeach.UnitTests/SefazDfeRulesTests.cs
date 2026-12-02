using System.Net.Security;
using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;
using System.Security.Cryptography.Xml;
using System.Text;
using System.Xml;
using System.Xml.Linq;
using LongBeach.Application.Fiscal;
using LongBeach.Infrastructure.Fiscal;
using LongBeach.Testing;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.FileProviders;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Options;

namespace LongBeach.UnitTests;

public sealed class SefazDfeRulesTests
{
    private static readonly XNamespace N = "http://www.portalfiscal.inf.br/nfe";
    private static string Key(int number) => InvoiceXmlReader.Read(InvoiceFixture.Bytes(number), InvoiceFixture.Recipient, 2).AccessKey;

    [Fact]
    public void Distribution_request_follows_the_national_schema_with_a_fifteen_digit_nsu()
    {
        var envelope = XDocument.Parse(SefazDfeRules.DistributionByNsu(1, "35", InvoiceFixture.Recipient, 42));
        var query = envelope.Descendants(N + "distDFeInt").Single();
        Assert.Equal("1.01", (string?)query.Attribute("versao"));
        Assert.Equal("1", query.Element(N + "tpAmb")!.Value);
        Assert.Equal("35", query.Element(N + "cUFAutor")!.Value);
        Assert.Equal(InvoiceFixture.Recipient, query.Element(N + "CNPJ")!.Value);
        Assert.Equal("000000000000042", query.Element(N + "distNSU")!.Element(N + "ultNSU")!.Value);
        Assert.Equal("http://www.portalfiscal.inf.br/nfe/wsdl/NFeDistribuicaoDFe", query.Parent!.Parent!.Name.NamespaceName);

        var byKey = XDocument.Parse(SefazDfeRules.DistributionByKey(2, "35", InvoiceFixture.Recipient, Key(10)));
        Assert.Equal(Key(10), byKey.Descendants(N + "chNFe").Single().Value);
        Assert.Throws<SefazRuleException>(() => SefazDfeRules.DistributionByKey(2, "35", InvoiceFixture.Recipient, "1".PadLeft(44, '1')));
        Assert.Throws<SefazRuleException>(() => SefazDfeRules.DistributionByNsu(3, "35", InvoiceFixture.Recipient, 0));
        Assert.Throws<SefazRuleException>(() => SefazDfeRules.DistributionByNsu(1, "SP", InvoiceFixture.Recipient, 0));
    }

    [Fact]
    public void Distribution_response_is_unzipped_and_classified_by_schema()
    {
        var key = Key(11);
        var soap = SefazFixture.Distribution("138", 8, 9, 2,
            (7, "resNFe_v1.01.xsd", SefazFixture.Summary(key)),
            (8, "procNFe_v4.00.xsd", InvoiceFixture.Bytes(11)));
        var response = SefazDfeRules.ParseDistribution(soap);
        Assert.Equal("138", response.Status); Assert.Equal(8, response.LastNsu); Assert.Equal(9, response.MaxNsu);
        Assert.Equal(new long[] { 7, 8 }, response.Documents.Select(d => d.Nsu));
        Assert.Equal(new[] { "Summary", "Invoice" }, response.Documents.Select(d => SefazDfeRules.Kind(d.Schema)));
        Assert.Equal(InvoiceFixture.Bytes(11), response.Documents[1].Content);
        Assert.Equal("EventSummary", SefazDfeRules.Kind("resEvento_v1.01.xsd"));
        Assert.Equal("Event", SefazDfeRules.Kind("procEventoNFe_v1.00.xsd"));

        var summary = SefazDfeRules.ParseSummary(response.Documents[0].Content);
        Assert.Equal(key, summary.AccessKey); Assert.Equal(SefazFixture.Issuer, summary.IssuerTaxId);
        Assert.Equal(878.90m, summary.Total); Assert.Equal("1", summary.Situation);
        Assert.Equal(new DateTimeOffset(2026, 12, 1, 0, 54, 15, TimeSpan.Zero), summary.IssuedAt);

        var (eventKey, eventType) = SefazDfeRules.EventReference(SefazFixture.CancellationEvent(key));
        Assert.Equal(key, eventKey); Assert.Equal("110111", eventType);

        var empty = SefazDfeRules.ParseDistribution(SefazFixture.Distribution("137", 9, 9, 2));
        Assert.Equal("137", empty.Status); Assert.Empty(empty.Documents);
        Assert.True(SefazDfeRules.IsDisabled(SefazDfeRules.ParseDistribution(SefazFixture.Distribution("656", 9, 9, 2)).Status));
    }

    [Fact]
    public void Distribution_response_rejects_duplicated_nsu_invalid_content_and_dtd()
    {
        var duplicated = SefazFixture.Distribution("138", 2, 2, 2, (1, "resNFe_v1.01.xsd", SefazFixture.Summary(Key(12))), (1, "resNFe_v1.01.xsd", SefazFixture.Summary(Key(13))));
        Assert.Equal("SEFAZ_SCHEMA", Assert.Throws<SefazRuleException>(() => SefazDfeRules.ParseDistribution(duplicated)).Message);
        var notZip = SefazFixture.Distribution("138", 1, 1, 2, (1, "resNFe_v1.01.xsd", SefazFixture.Summary(Key(14))))
            .Replace(Convert.ToBase64String(SefazFixture.Gzip(SefazFixture.Summary(Key(14)))), Convert.ToBase64String(Encoding.UTF8.GetBytes("texto")));
        Assert.Equal("SEFAZ_SCHEMA", Assert.Throws<SefazRuleException>(() => SefazDfeRules.ParseDistribution(notZip)).Message);
        var dtd = "<?xml version=\"1.0\"?><!DOCTYPE x [<!ENTITY e \"x\">]><x>&e;</x>";
        Assert.Equal("SEFAZ_SCHEMA", Assert.Throws<SefazRuleException>(() => SefazDfeRules.ParseDistribution(dtd)).Message);
        Assert.Equal("SEFAZ_SCHEMA", Assert.Throws<SefazRuleException>(() => SefazDfeRules.ParseDistribution("<html>erro</html>")).Message);
    }

    [Fact]
    public void Oversized_document_is_flagged_without_blocking_the_rest_of_the_batch()
    {
        var soap = SefazFixture.Distribution("138", 2, 2, 2,
            (1, "procNFe_v4.00.xsd", new byte[SefazDfeRules.MaximumDocumentBytes + 1]),
            (2, "resNFe_v1.01.xsd", SefazFixture.Summary(Key(17))));
        var response = SefazDfeRules.ParseDistribution(soap);
        Assert.Equal(2, response.LastNsu);
        Assert.True(response.Documents[0].Oversized); Assert.Empty(response.Documents[0].Content);
        Assert.False(response.Documents[1].Oversized); Assert.Equal(Key(17), SefazDfeRules.ParseSummary(response.Documents[1].Content).AccessKey);
    }

    [Fact]
    public void Acknowledgement_event_uses_the_national_identifier_and_brasilia_time()
    {
        var key = Key(15);
        var xml = XDocument.Parse(SefazDfeRules.AcknowledgementEvent(1, InvoiceFixture.Recipient, key, new DateTimeOffset(2026, 12, 2, 17, 30, 0, TimeSpan.Zero)));
        var info = xml.Root!.Element(N + "infEvento")!;
        Assert.Equal("ID210210" + key + "01", (string?)info.Attribute("Id"));
        Assert.Equal("91", info.Element(N + "cOrgao")!.Value);
        Assert.Equal("2026-12-02T14:30:00-03:00", info.Element(N + "dhEvento")!.Value);
        Assert.Equal("210210", info.Element(N + "tpEvento")!.Value);
        Assert.Equal("Ciencia da Operacao", info.Descendants(N + "descEvento").Single().Value);
        var envelope = XDocument.Parse(SefazDfeRules.EventEnvelope(xml.ToString(SaveOptions.DisableFormatting), 123));
        Assert.Equal("123", envelope.Descendants(N + "idLote").Single().Value);
        Assert.Single(envelope.Descendants(N + "evento"));
    }

    [Theory]
    [InlineData("128", "135", true)]
    [InlineData("128", "136", true)]
    [InlineData("128", "573", true)]
    [InlineData("128", "596", false)]
    [InlineData("489", "135", false)]
    public void Event_result_is_registered_only_for_accepted_statuses(string batch, string status, bool registered)
    {
        var result = SefazDfeRules.ParseEvent(SefazFixture.EventResult(batch, status));
        Assert.Equal(registered, result.Registered);
        if (batch == "128") { Assert.Equal(status, result.Status); Assert.Equal("135260000000099", result.Protocol); }
    }

    [Fact]
    public void Event_is_signed_with_the_arena_certificate_using_the_nfe_xmldsig_profile()
    {
        var path = Path.Combine(Path.GetTempPath(), "sefaz-test-" + Guid.NewGuid() + ".pfx");
        using var rsa = RSA.Create(2048);
        var request = new CertificateRequest($"CN=ARENA DE TESTE LTDA:{InvoiceFixture.Recipient}", rsa, HashAlgorithmName.SHA256, RSASignaturePadding.Pkcs1);
        using var certificate = request.CreateSelfSigned(DateTimeOffset.UtcNow.AddDays(-1), DateTimeOffset.UtcNow.AddDays(30));
        File.WriteAllBytes(path, certificate.Export(X509ContentType.Pkcs12, "senha-de-teste"));
        try
        {
            using var api = Api(new SefazDfeOptions { CertificatePath = path, CertificatePassword = "senha-de-teste" });
            var signed = api.SignEvent(SefazDfeRules.AcknowledgementEvent(2, InvoiceFixture.Recipient, Key(16), DateTimeOffset.UtcNow));
            var document = new XmlDocument { PreserveWhitespace = true }; document.LoadXml(signed);
            var signature = (XmlElement)document.GetElementsByTagName("Signature", SignedXml.XmlDsigNamespaceUrl)[0]!;
            Assert.Same(document.DocumentElement!.LastChild, signature);
            var verifier = new SignedXml(document); verifier.LoadXml(signature);
            Assert.True(verifier.CheckSignature(certificate, true));
            Assert.Equal(SignedXml.XmlDsigRSASHA1Url, verifier.SignatureMethod);
            Assert.Equal("#ID210210" + Key(16) + "01", ((Reference)verifier.SignedInfo!.References[0]!).Uri);
            Assert.Contains(Convert.ToBase64String(certificate.RawData), signed);
        }
        finally { File.Delete(path); }
    }

    [Fact]
    public void Certificate_of_another_company_expired_or_without_key_is_refused()
    {
        using var rsa = RSA.Create(2048);
        var other = new CertificateRequest("CN=OUTRA EMPRESA:11222333000181", rsa, HashAlgorithmName.SHA256, RSASignaturePadding.Pkcs1);
        using var otherCertificate = other.CreateSelfSigned(DateTimeOffset.UtcNow.AddDays(-1), DateTimeOffset.UtcNow.AddDays(30));
        Assert.Throws<SefazRuleException>(() => SefazDfeApi.ValidateCertificate(otherCertificate, InvoiceFixture.Recipient, DateTimeOffset.UtcNow));
        var arena = new CertificateRequest($"CN=ARENA:{InvoiceFixture.Recipient}", rsa, HashAlgorithmName.SHA256, RSASignaturePadding.Pkcs1);
        using var expired = arena.CreateSelfSigned(DateTimeOffset.UtcNow.AddDays(-30), DateTimeOffset.UtcNow.AddDays(-1));
        Assert.Throws<SefazRuleException>(() => SefazDfeApi.ValidateCertificate(expired, InvoiceFixture.Recipient, DateTimeOffset.UtcNow));
        using var valid = arena.CreateSelfSigned(DateTimeOffset.UtcNow.AddDays(-1), DateTimeOffset.UtcNow.AddDays(30));
        using var publicOnly = X509CertificateLoader.LoadCertificate(valid.RawData);
        Assert.Throws<SefazRuleException>(() => SefazDfeApi.ValidateCertificate(publicOnly, InvoiceFixture.Recipient, DateTimeOffset.UtcNow));
        SefazDfeApi.ValidateCertificate(valid, InvoiceFixture.Recipient, DateTimeOffset.UtcNow);
    }

    [Fact]
    public void Server_trust_never_ignores_the_host_name_and_needs_roots_for_chain_errors()
    {
        Assert.True(SefazDfeApi.TrustServer(null, null, SslPolicyErrors.None, []));
        Assert.False(SefazDfeApi.TrustServer(null, null, SslPolicyErrors.RemoteCertificateNameMismatch, []));
        Assert.False(SefazDfeApi.TrustServer(null, null, SslPolicyErrors.RemoteCertificateChainErrors | SslPolicyErrors.RemoteCertificateNameMismatch, []));
        Assert.False(SefazDfeApi.TrustServer(null, null, SslPolicyErrors.RemoteCertificateChainErrors, []));
    }

    [Fact]
    public void Options_require_matching_environment_certificate_and_sefaz_interval()
    {
        var options = new SefazDfeOptions { Enabled = true, CertificatePath = "/run/secrets/a1.pfx" };
        Assert.Empty(options.ConfigurationProblems(2, InvoiceFixture.Recipient, new TestHost("Development")));
        Assert.Empty(options.ConfigurationProblems(1, InvoiceFixture.Recipient, new TestHost("Production")));
        Assert.NotEmpty(options.ConfigurationProblems(2, InvoiceFixture.Recipient, new TestHost("Production")));
        Assert.NotEmpty(options.ConfigurationProblems(1, InvoiceFixture.Recipient, new TestHost("Development")));
        Assert.NotEmpty(new SefazDfeOptions { CertificatePath = "x", IntervalMinutes = 30 }.ConfigurationProblems(2, InvoiceFixture.Recipient, new TestHost("Development")));
        Assert.NotEmpty(new SefazDfeOptions().ConfigurationProblems(2, InvoiceFixture.Recipient, new TestHost("Development")));
        Assert.Equal("www1.nfe.fazenda.gov.br", SefazDfeOptions.DistributionAddress(1).Host);
        Assert.Equal("hom1.nfe.fazenda.gov.br", SefazDfeOptions.DistributionAddress(2).Host);
        Assert.Equal("www.nfe.fazenda.gov.br", SefazDfeOptions.EventAddress(1).Host);
    }

    private static SefazDfeApi Api(SefazDfeOptions options) => new(Options.Create(options),
        new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?> { ["Fiscal:RecipientCnpj"] = InvoiceFixture.Recipient, ["Fiscal:Environment"] = "2" }).Build(),
        new TestHost("Development"), TimeProvider.System);

    private sealed class TestHost(string name) : IHostEnvironment
    {
        public string EnvironmentName { get; set; } = name;
        public string ApplicationName { get; set; } = "LongBeach.Tests";
        public string ContentRootPath { get; set; } = "/test-only";
        public IFileProvider ContentRootFileProvider { get; set; } = new NullFileProvider();
    }
}
