using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;

namespace LongBeach.Domain.Messaging;

/// <summary>Deterministic detection of a customer asking for a person. Runs before any model call.</summary>
public static partial class MessagingHandoff
{
    public const string Confirmation = "Certo, um atendente vai te responder por aqui.";

    private const string Article = "(?:(?:o|a|um|uma) )?";
    private const string Target = "atendente|humano|atendimento humano|pessoa de verdade|alguem de verdade|alguem real";
    private const string Polite = "(?:,? (?:por favor|pf|pfv|pls))?";
    private const string End = "(?= ?(?:por favor|pf|pfv|pls)?$)";

    // The whole message is the request: "atendente", "um humano, por favor".
    [GeneratedRegex("^(?:(?:por favor|pf|pfv),? )?" + Article + "(?:" + Target + "|atendente humano|uma pessoa)" + Polite + "$")]
    private static partial Regex Bare();

    [GeneratedRegex(@"\b(?:(?:falar|conversar) com " + Article + "(?:atendente|humano|pessoa de verdade|pessoa real)"
        + "|(?:falar|conversar) com (?:uma|alguma) pessoa"
        + "|(?:falar|conversar) com alguem(?: de verdade| real| humano|" + End + ")"
        + "|(?:falar|conversar) com " + Article + "(?:recepcao|recepcionista|gerente|responsavel|dono|dona)"
        + "|(?:quero|queria|gostaria de|preciso(?: de)?|precisava(?: de)?|precisando de) " + Article + "(?:atendente|humano)"
        + "|quero ser atendid[oa] por (?:um |uma )?(?:atendente|humano|pessoa)"
        + "|chama(?:r)? " + Article + "(?:atendente|humano|alguem)"
        + "|(?:passa|passe|passar|transfere|transfira|transferir|encaminha|encaminhe) (?:pra|para) " + Article + "(?:atendente|humano|pessoa)"
        + "|mand(?:a|e|ar) " + Article + "(?:atendente|humano)"
        + "|cade " + Article + "atendente|alguem me atende|pessoa real"
        + "|(?:quero|preciso(?: de)?|gostaria de) " + Article + @"atendimento humano)\b"
        // Only the whole message, otherwise "tem alguem na lista?" would match.
        + "|^tem (?:alguem|algum atendente|algum humano|alguma pessoa|atendente|humano)(?: (?:ai|ae|de verdade|real|pra me atender|para me atender))?" + Polite + "$")]
    private static partial Regex Phrase();

    [GeneratedRegex(@"\bnao quero (?:mais )?(?:falar|conversar) com (?:um |uma |o |a )?(?:robo|ia|bot|maquina)\b|\b(?:vc|voce) e (?:um |uma )?(?:robo|bot)\b")]
    private static partial Regex AboutBot();

    [GeneratedRegex(@"\bnao (?:quero|preciso|precisa)\b")]
    private static partial Regex Refusal();

    [GeneratedRegex(@"\b(?:atendente|humano|pessoa)\b")]
    private static partial Regex HumanWord();

    public static bool Requested(string? text)
    {
        var clean = Normalize(text);
        if (clean.Length == 0) return false;
        if (AboutBot().IsMatch(clean)) return true;
        // "não preciso de atendente, quero só o horário" is not a request. Each clause is read once.
        foreach (var clause in clean.Split(',', '.', ';'))
        {
            var refusal = Refusal().Match(clause);
            if (refusal.Success && HumanWord().IsMatch(clause[(refusal.Index + refusal.Length)..])) return false;
        }
        return Bare().IsMatch(clean) || Phrase().IsMatch(clean);
    }

    /// <summary>Lower case, no accents, single spaces, no trailing punctuation.</summary>
    public static string Normalize(string? text)
    {
        if (string.IsNullOrWhiteSpace(text)) return "";
        var builder = new StringBuilder(text.Length);
        var space = false;
        foreach (var c in text.Normalize(NormalizationForm.FormD))
        {
            if (CharUnicodeInfo.GetUnicodeCategory(c) == UnicodeCategory.NonSpacingMark) continue;
            if (char.IsWhiteSpace(c)) { space = builder.Length > 0; continue; }
            if (space) { builder.Append(' '); space = false; }
            builder.Append(char.ToLowerInvariant(c));
        }
        return builder.ToString().TrimEnd(' ', '.', '!', '?');
    }
}
