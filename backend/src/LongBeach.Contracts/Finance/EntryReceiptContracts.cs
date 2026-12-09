namespace LongBeach.Contracts.Finance;

/// <summary>Recebimento integral de um lançamento Receber. O valor deve ser igual ao do lançamento.</summary>
public sealed record EntryReceiptInput(Guid OperationId, decimal Amount, DateOnly ReceivedDate, int Version, string Method, string? Notes);

/// <summary>Estorno de um recebimento registrado: um novo item no diário, nunca a edição do passado.</summary>
public sealed record EntryReceiptReversalInput(Guid OperationId, int Version, string Reason);

public sealed record EntryReceiptItem(
    Guid Id, string Type, Guid? ReversesId, decimal Amount, DateOnly ReceivedDate, string Method,
    string? Notes, string? Reason, Guid ActorId, DateTimeOffset RecordedAtUtc, bool Reversed);

/// <summary>Situação do lançamento depois da operação, com o diário de recebimentos e estornos em ordem cronológica.</summary>
public sealed record EntryReceiptHistory(Guid EntryId, int Version, string Status, decimal Amount, string PaidDate, IReadOnlyList<EntryReceiptItem> Items);
