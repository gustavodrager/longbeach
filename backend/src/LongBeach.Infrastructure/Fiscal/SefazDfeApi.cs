using System.Net;
using System.Net.Http.Headers;
using System.Net.Security;
using System.Security.Authentication;
using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;
using System.Security.Cryptography.Xml;
using System.Text;
using System.Xml;
using LongBeach.Application.Fiscal;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Options;

namespace LongBeach.Infrastructure.Fiscal;

/// <summary>
/// Cliente SOAP da SEFAZ com o certificado A1 da Arena (mTLS). Carrega o certificado somente quando usado:
/// com a integração desligada, a API sobe sem credenciais.
/// </summary>
public sealed class SefazDfeApi(IOptions<SefazDfeOptions> options, IConfiguration configuration, IHostEnvironment host, TimeProvider time) : ISefazDfeApi, IDisposable
{
    private readonly object gate = new();
    private X509Certificate2? certificate;
    private HttpMessageInvoker? transport;
    private SefazDfeOptions Options => options.Value;
    public int Environment => configuration.GetValue("Fiscal:Environment", 1);
    public string Recipient => configuration["Fiscal:RecipientCnpj"] ?? "";

    public Task<string> Distribution(string soapEnvelope, CancellationToken ct) =>
        Post(SefazDfeOptions.DistributionAddress(Environment), SefazDfeRules.DistributionAction, soapEnvelope, ct);

    public Task<string> Event(string soapEnvelope, CancellationToken ct) =>
        Post(SefazDfeOptions.EventAddress(Environment), SefazDfeRules.EventAction, soapEnvelope, ct);

    public string SignEvent(string eventXml)
    {
        var signer = Certificate();
        using var key = signer.GetRSAPrivateKey() ?? throw new SefazRuleException("O certificado A1 não possui chave RSA privada.");
        var document = new XmlDocument { PreserveWhitespace = true, XmlResolver = null };
        using (var reader = XmlReader.Create(new StringReader(eventXml), new XmlReaderSettings { DtdProcessing = DtdProcessing.Prohibit, XmlResolver = null }))
            document.Load(reader);
        var info = document.GetElementsByTagName("infEvento", SefazDfeRules.Nfe.NamespaceName).OfType<XmlElement>().SingleOrDefault()
            ?? throw new SefazRuleException("Evento sem infEvento.");
        var signed = new SignedXml(document) { SigningKey = key };
        // Padrão da NF-e: C14N, RSA-SHA1 e referência ao Id do infEvento.
        signed.SignedInfo!.CanonicalizationMethod = SignedXml.XmlDsigC14NTransformUrl;
        signed.SignedInfo.SignatureMethod = SignedXml.XmlDsigRSASHA1Url;
        var reference = new Reference("#" + info.GetAttribute("Id")) { DigestMethod = SignedXml.XmlDsigSHA1Url };
        reference.AddTransform(new XmlDsigEnvelopedSignatureTransform());
        reference.AddTransform(new XmlDsigC14NTransform());
        signed.AddReference(reference);
        var keyInfo = new KeyInfo();
        keyInfo.AddClause(new KeyInfoX509Data(signer));
        signed.KeyInfo = keyInfo;
        signed.ComputeSignature();
        document.DocumentElement!.AppendChild(document.ImportNode(signed.GetXml(), true));
        return document.OuterXml;
    }

    private async Task<string> Post(Uri address, string action, string soapEnvelope, CancellationToken ct)
    {
        var invoker = Transport();
        using var request = new HttpRequestMessage(HttpMethod.Post, address)
        { Content = new StringContent(soapEnvelope, Encoding.UTF8) };
        request.Content.Headers.ContentType = MediaTypeHeaderValue.Parse($"application/soap+xml; charset=utf-8; action=\"{action}\"");
        using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(Options.TimeoutSeconds), time);
        using var linked = CancellationTokenSource.CreateLinkedTokenSource(ct, timeout.Token);
        using var response = await invoker.SendAsync(request, linked.Token);
        var bytes = await ReadLimited(response.Content, linked.Token);
        // A SEFAZ devolve falhas de SOAP com status 500; o corpo é avaliado pelas regras antes de qualquer gravação.
        if (response.StatusCode is not (HttpStatusCode.OK or HttpStatusCode.InternalServerError))
            throw new HttpRequestException("SEFAZ HTTP", null, response.StatusCode);
        return Encoding.UTF8.GetString(bytes);
    }

    private static async Task<byte[]> ReadLimited(HttpContent content, CancellationToken ct)
    {
        await using var stream = await content.ReadAsStreamAsync(ct);
        using var buffer = new MemoryStream();
        var chunk = new byte[81920]; int read;
        while ((read = await stream.ReadAsync(chunk, ct)) > 0)
        {
            if (buffer.Length + read > SefazDfeRules.MaximumResponseBytes * 2L) throw new SefazRuleException("SEFAZ_SIZE");
            buffer.Write(chunk, 0, read);
        }
        return buffer.ToArray();
    }

    private HttpMessageInvoker Transport()
    {
        lock (gate)
        {
            if (!Options.Enabled) throw new SefazRuleException("Captura de notas na SEFAZ desabilitada.");
            var problems = Options.ConfigurationProblems(Environment, Recipient, host);
            if (problems.Count > 0) throw new SefazRuleException(problems[0]);
            var client = Certificate();
            if (transport is not null) return transport;
            var roots = LoadRoots();
            transport = new HttpMessageInvoker(new SocketsHttpHandler
            {
                AllowAutoRedirect = false,
                UseCookies = false,
                AutomaticDecompression = DecompressionMethods.GZip | DecompressionMethods.Deflate,
                PooledConnectionLifetime = TimeSpan.FromMinutes(5),
                SslOptions = new()
                {
                    EnabledSslProtocols = SslProtocols.Tls12 | SslProtocols.Tls13,
                    ClientCertificates = new X509CertificateCollection { client },
                    RemoteCertificateValidationCallback = (_, server, chain, errors) => TrustServer(server, chain, errors, roots)
                }
            });
            return transport;
        }
    }

    /// <summary>Aceita a cadeia do sistema ou, se configuradas, as raízes ICP-Brasil. Nome do servidor nunca é dispensado.</summary>
    public static bool TrustServer(X509Certificate? server, X509Chain? chain, SslPolicyErrors errors, X509Certificate2Collection roots)
    {
        if (errors == SslPolicyErrors.None) return true;
        if (errors != SslPolicyErrors.RemoteCertificateChainErrors || server is null || roots.Count == 0) return false;
        using var leaf = X509CertificateLoader.LoadCertificate(server.GetRawCertData());
        using var custom = new X509Chain();
        custom.ChainPolicy.TrustMode = X509ChainTrustMode.CustomRootTrust;
        custom.ChainPolicy.CustomTrustStore.AddRange(roots);
        custom.ChainPolicy.RevocationMode = X509RevocationMode.NoCheck;
        if (chain is not null)
            foreach (var element in chain.ChainElements) custom.ChainPolicy.ExtraStore.Add(element.Certificate);
        return custom.Build(leaf);
    }

    private X509Certificate2Collection LoadRoots()
    {
        var roots = new X509Certificate2Collection();
        if (string.IsNullOrWhiteSpace(Options.TrustedRootsPath)) return roots;
        try { roots.ImportFromPemFile(Options.TrustedRootsPath); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or CryptographicException)
        { throw new SefazRuleException("Não foi possível carregar as raízes ICP-Brasil configuradas."); }
        return roots;
    }

    // Na produção (Linux) a chave fica só em memória. O macOS não aceita esse modo; ali a chave
    // usa o chaveiro temporário, o que só afeta o desenvolvimento local.
    private static X509KeyStorageFlags KeyStorage =>
        OperatingSystem.IsMacOS() ? X509KeyStorageFlags.DefaultKeySet : X509KeyStorageFlags.EphemeralKeySet;

    private X509Certificate2 Certificate()
    {
        lock (gate)
        {
            if (certificate is null)
            {
                try
                {
                    certificate = X509CertificateLoader.LoadPkcs12FromFile(Options.CertificatePath, Options.CertificatePassword, KeyStorage);
                }
                catch (Exception e) when (e is IOException or UnauthorizedAccessException or CryptographicException or ArgumentException)
                { throw new SefazRuleException("Não foi possível carregar o certificado A1. Confira o arquivo e a senha no servidor."); }
            }
            ValidateCertificate(certificate, Recipient, time.GetUtcNow());
            return certificate;
        }
    }

    public static void ValidateCertificate(X509Certificate2 value, string recipient, DateTimeOffset now)
    {
        if (!value.HasPrivateKey) throw new SefazRuleException("O certificado A1 não contém a chave privada.");
        if (now < value.NotBefore.ToUniversalTime() || now > value.NotAfter.ToUniversalTime())
            throw new SefazRuleException("O certificado A1 está fora da validade.");
        if (recipient.Length == 14 && !value.Subject.Contains(recipient, StringComparison.Ordinal))
            throw new SefazRuleException("O certificado A1 não pertence ao CNPJ configurado da Arena.");
    }

    public DateTimeOffset? CertificateExpiry()
    {
        try { return Certificate().NotAfter.ToUniversalTime(); }
        catch (SefazRuleException) { return null; }
    }

    public void Dispose()
    {
        transport?.Dispose();
        certificate?.Dispose();
    }
}
