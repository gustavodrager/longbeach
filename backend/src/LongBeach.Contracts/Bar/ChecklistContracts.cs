namespace LongBeach.Contracts.Bar;

public sealed record ChecklistEntryResponse(Guid Id, string Title, bool Checked, string? CheckedBy, DateTimeOffset? CheckedAtUtc);
public sealed record ChecklistResponse(string Date, ChecklistEntryResponse[] Items);
public sealed record ChecklistEntryInput(Guid Id, string Title);
public sealed record ChecklistCheckInput(string Date, bool Checked);
