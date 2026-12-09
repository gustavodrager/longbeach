using LongBeach.Contracts.Bar;
using LongBeach.Domain.Cash;
namespace LongBeach.Application.Bar;
public interface IBarCash
{
    Task<CashHistoryPage> History(string? search, string? state, int page, CancellationToken ct);
    Task<CashHistoryRow?> Current(CancellationToken ct);
    Task<CashDetails> Details(Guid id, CancellationToken ct);
    Task<IReadOnlyList<CashRegister>> Registers(CancellationToken ct);
    Task<CashRegister> CreateRegister(string name, CancellationToken ct);
    Task<IReadOnlyList<CashSession>> Sessions(CancellationToken ct);
    async Task<IReadOnlyList<CashSession>> Sessions(Guid actor, bool all, CancellationToken ct) => (await Sessions(ct)).Where(x => all || x.OpenedBy == actor).ToArray();
    Task<CashSession> Open(OpenCashInput input, Guid actor, CancellationToken ct);
    Task<CashSession> Move(Guid id, CashMovementInput input, string kind, Guid actor, CancellationToken ct);
    /// <summary>An owner may record a movement in a session opened by someone else; the movement keeps who did it.</summary>
    Task<CashSession> Move(Guid id, CashMovementInput input, string kind, Guid actor, bool owner, CancellationToken ct) => Move(id, input, kind, actor, ct);
    Task<CashClosing> Close(Guid id, CloseCashInput input, Guid actor, bool supervisor, CancellationToken ct);
    Task<CashSession> Reopen(Guid id, string reason, Guid actor, Guid? operationId, CancellationToken ct) => Reopen(id, reason, actor, ct);
    Task<CashSession> Reopen(Guid id, string reason, Guid actor, CancellationToken ct);
}
