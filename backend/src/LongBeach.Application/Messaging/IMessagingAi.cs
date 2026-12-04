using LongBeach.Contracts.Messaging;

namespace LongBeach.Application.Messaging;

public sealed record MessagingAiDecision(string Action, string? FaqId = null, string? ActivityKey = null, string? Confirmation = null);
/// <summary>Arena content approved by management; the only facts a drafted reply may state.</summary>
public sealed record MessagingSource(Guid Id, string Title, string Content);
public sealed record MessagingDraft(string Text, bool NeedsHuman);
public interface IMessagingAi
{
    bool Configured { get; }
    Task<MessagingAiDecision> DecideAsync(string text, IReadOnlyList<FaqDto> faqs,
        IReadOnlyList<MessagingActivityDto> activities, CancellationToken ct);
    /// <summary>Null when no usable draft was produced.</summary>
    Task<MessagingDraft?> DraftAsync(string transcript, IReadOnlyList<MessagingSource> sources, bool autonomous, CancellationToken ct);
    /// <summary>Independent check of a reply nobody will review. False when blocked or when the check is unavailable.</summary>
    Task<bool> ApproveAsync(string reply, IReadOnlyList<MessagingSource> sources, CancellationToken ct);
}
public interface IMessagingAssistant
{
    Task<MessagingSuggestionDto> SuggestAsync(Guid conversationId, CancellationToken ct);
}
