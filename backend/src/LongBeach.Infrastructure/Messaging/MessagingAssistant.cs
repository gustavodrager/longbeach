using System.Text.Json;
using System.Text.RegularExpressions;
using LongBeach.Application.Messaging;
using LongBeach.Contracts.Messaging;
using LongBeach.Domain.Messaging;
using LongBeach.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace LongBeach.Infrastructure.Messaging;

/// <summary>
/// What the model is allowed to see: content approved by management and the recent conversation. Never
/// schedules, bar balances, names or phone numbers.
/// </summary>
public sealed partial class MessagingAssistant(LongBeachDbContext db, IMessagingAi ai) : IMessagingAssistant
{
    public const string AiReplyContext = "AiReply";
    private const int TranscriptMessages = 20;

    // Document, card and phone numbers typed in the chat are not needed to answer.
    [GeneratedRegex(@"\+?\d(?:[\d .()/-]{6,}\d)")]
    private static partial Regex LongNumber();

    public async Task<IReadOnlyList<MessagingSource>> SourcesAsync(CancellationToken ct)
    {
        var faqs = await db.Set<MessagingFaq>().AsNoTracking().Where(row => row.Approved).OrderBy(row => row.Id).Take(100)
            .Select(row => new MessagingSource(row.Id, row.Question, row.Answer)).ToListAsync(ct);
        faqs.AddRange(await db.Set<MessagingKnowledge>().AsNoTracking().Where(row => row.Approved).OrderBy(row => row.Id)
            .Select(row => new MessagingSource(row.Id, row.Title, row.Content)).ToListAsync(ct));
        return faqs;
    }

    /// <summary>Changes whenever approved content changes, so a queued reply is not sent with outdated facts.</summary>
    public static Guid Version(IReadOnlyList<MessagingSource> sources) =>
        MessagingCalendar.StableId("sources", JsonSerializer.Serialize(sources));

    public async Task<string> TranscriptAsync(Guid conversationId, CancellationToken ct)
    {
        var recent = await db.Set<MessagingMessage>().AsNoTracking()
            .Where(row => row.ConversationId == conversationId && row.State != "Cancelled" && row.State != "Failed" && row.Text != ""
                && row.Purpose != "BarStatement" && row.Purpose != "ClassReminder" && row.Purpose != "RentalReminder"
                && row.Purpose != "ConfirmationRequest" && (row.ContextKind == null || row.ContextKind != "PrivateReply"))
            .OrderByDescending(row => row.OccurredAtUtc).ThenByDescending(row => row.Id).Take(TranscriptMessages)
            .Select(row => new { row.Direction, row.Text }).ToListAsync(ct);
        recent.Reverse();
        return string.Join('\n', recent.Select(row => $"{(row.Direction == "Inbound" ? "Cliente" : "Equipe")}: {Redact(row.Text)}"));
    }

    // One line per message and no angle brackets, so a message cannot imitate the prompt structure.
    public static string Redact(string text)
    {
        var line = string.Join(' ', LongNumber().Replace(text, "[número]").Replace('<', '‹').Replace('>', '›')
            .Split(['\r', '\n'], StringSplitOptions.RemoveEmptyEntries));
        return line.Length > 1000 ? line[..1000] : line;
    }

    public async Task<MessagingSuggestionDto> SuggestAsync(Guid conversationId, CancellationToken ct)
    {
        if (!await db.Set<MessagingConversation>().AnyAsync(row => row.Id == conversationId, ct))
            throw new MessagingRuleException("Conversa não encontrada.", 404);
        if (!ai.Configured) throw new MessagingRuleException("A sugestão por IA ainda não está disponível.", 409);
        var sources = await SourcesAsync(ct);
        if (sources.Count == 0) throw new MessagingRuleException("Aprove uma resposta ou um material da arena antes de pedir sugestões.", 409);
        var transcript = await TranscriptAsync(conversationId, ct);
        if (transcript.Length == 0) throw new MessagingRuleException("Esta conversa ainda não tem texto para responder.", 409);
        var draft = await ai.DraftAsync(transcript, sources, false, ct)
            ?? throw new MessagingRuleException("Não foi possível gerar a sugestão agora. Escreva a resposta ou tente novamente.", 503);
        return new(draft.Text, draft.NeedsHuman);
    }
}
