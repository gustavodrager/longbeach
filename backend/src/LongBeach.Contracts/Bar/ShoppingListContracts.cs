namespace LongBeach.Contracts.Bar;

public sealed record ShoppingItemInput(Guid Id, string Kind, string Description, string? Details = null, bool Urgent = false);
public sealed record ShoppingItemResponse(Guid Id, string Kind, string Description, string? Details, bool Urgent, string State,
    string CreatedBy, DateTimeOffset CreatedAtUtc, string? ResolvedBy, DateTimeOffset? ResolvedAtUtc);
public sealed record ShoppingListResponse(IReadOnlyList<ShoppingItemResponse> Open, IReadOnlyList<ShoppingItemResponse> Done);
