using LongBeach.Contracts.Finance;

namespace LongBeach.Application.Finance;

public interface IEntryReceipts
{
    Task<EntryReceiptHistory> History(Guid entryId, CancellationToken ct);
    Task<EntryReceiptHistory> Receive(Guid entryId, EntryReceiptInput input, CancellationToken ct);
    Task<EntryReceiptHistory> Reverse(Guid entryId, Guid receiptId, EntryReceiptReversalInput input, CancellationToken ct);
}
