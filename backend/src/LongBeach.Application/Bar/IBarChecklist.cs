using LongBeach.Contracts.Bar;

namespace LongBeach.Application.Bar;

public interface IBarChecklist
{
    Task<ChecklistResponse> Today(CancellationToken ct);
    Task<ChecklistResponse> Add(ChecklistEntryInput input, Guid actor, CancellationToken ct);
    Task<ChecklistResponse> Remove(Guid id, Guid actor, CancellationToken ct);
    Task<ChecklistResponse> Check(Guid id, ChecklistCheckInput input, Guid actor, CancellationToken ct);
}
