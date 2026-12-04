using System.Text.RegularExpressions;

namespace LongBeach.Domain.Messaging;

/// <summary>
/// High precision checks applied to model-written text before it may be sent without review. They only
/// block what can be asserted without context; the model judge is the second, broader control.
/// </summary>
public static partial class MessagingReplyGuard
{
    public const int MaxReplyLength = 1500;

    [GeneratedRegex(@"r\$ ?(\d+(?:[.,]\d+)*)|(?<![\d.,])(\d+(?:[.,]\d+)*) ?reais\b")]
    private static partial Regex Amount();

    [GeneratedRegex(@"[€£]|(?<!\br ?)\$|\b(?:usd|eur|euros?|dolar(?:es)?|dollars?)\b")]
    private static partial Regex ForeignCurrency();

    [GeneratedRegex(@"(?<![\d.,])(\d{1,3}(?:[.,]\d{1,2})?) ?(?:%|por ?cento\b)")]
    private static partial Regex Percent();

    [GeneratedRegex(@"\b(?:esta|estao|ta|tao|foi|foram|ficou|ficaram)(?: ja| tudo)? (?:confirmad|agendad|reservad|registrad|cancelad|remarcad)[oa]s?\b"
        + @"|\bja (?:agendei|confirmei|reservei|registrei|cancelei|remarquei|agendamos|confirmamos|reservamos|registramos|cancelamos|remarcamos)\b"
        + @"|\b(?:agendamento|reserva|pedido|horario|compra|pagamento) (?:confirmad|finalizad|concluid|efetuad|realizad|aprovad|recebid)[oa]s?\b")]
    private static partial Regex Confirmation();

    [GeneratedRegex(@"\bpix\b|\bchave\b|\bagencia\b|\bconta corrente\b")]
    private static partial Regex PaymentWord();

    // CPF, CNPJ, phone, random key or e-mail shaped token.
    [GeneratedRegex(@"\d{3}\.?\d{3}\.?\d{3}-?\d{2}|\d{2}\.?\d{3}\.?\d{3}/?\d{4}-?\d{2}|\+?\d{10,14}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|[a-z0-9._%+-]{1,64}@[a-z0-9.-]{1,80}\.[a-z]{2,10}")]
    private static partial Regex PaymentKey();

    [GeneratedRegex(@"(?:https?://|www\.)[^\s]{1,300}")]
    private static partial Regex Link();

    [GeneratedRegex(@"\bverificador(?:a|es)?\b|\brevisor(?:a|es)?\b|\bblock\b[""'\s:=]{0,4}false\b")]
    private static partial Regex AddressesJudge();

    /// <summary>Returns why the text cannot be sent by itself, or null when these checks pass.</summary>
    public static string? Reason(string text, IEnumerable<string> approvedSources)
    {
        if (string.IsNullOrWhiteSpace(text)) return "vazio";
        if (text.Length > MaxReplyLength) return "tamanho";
        var reply = MessagingHandoff.Normalize(text);
        var sources = MessagingHandoff.Normalize(string.Join('\n', approvedSources));
        if (AddressesJudge().IsMatch(reply)) return "injecao";
        if (ForeignCurrency().IsMatch(reply)) return "valor";
        var approvedAmounts = Amount().Matches(sources).Select(Cents).ToHashSet();
        if (Amount().Matches(reply).Select(Cents).Any(value => !approvedAmounts.Contains(value))) return "valor";
        var approvedPercents = Percent().Matches(sources).Select(match => match.Groups[1].Value).ToHashSet();
        if (Percent().Matches(reply).Any(match => !approvedPercents.Contains(match.Groups[1].Value))) return "promocao";
        if (Confirmation().IsMatch(reply)) return "confirmacao";
        if (PaymentWord().IsMatch(reply) && PaymentKey().Matches(reply).Any(key => !sources.Contains(key.Value, StringComparison.Ordinal))) return "pagamento";
        if (Link().Matches(reply).Any(link => !sources.Contains(link.Value.TrimEnd('.', ',', ')', '!', '?'), StringComparison.Ordinal))) return "link";
        return null;
    }

    // "R$ 1.250,50", "1250,5" and "80" are compared by value, not by how they were typed.
    private static string Cents(Match match)
    {
        var raw = (match.Groups[1].Success ? match.Groups[1].Value : match.Groups[2].Value).TrimEnd('.', ',');
        var separator = raw.LastIndexOfAny([',', '.']);
        var decimals = separator >= 0 && raw.Length - separator - 1 is 1 or 2;
        var whole = new string((decimals ? raw[..separator] : raw).Where(char.IsAsciiDigit).ToArray()).TrimStart('0');
        var fraction = decimals ? raw[(separator + 1)..].PadRight(2, '0') : "00";
        return $"{whole}.{fraction}";
    }
}
