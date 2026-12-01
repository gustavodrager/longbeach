using System.Text.Json;
using LongBeach.Contracts.Operations;
namespace LongBeach.Application.Operations;
public interface IRentalGroups
{
    Task<RentalMonthPreview> Preview(Guid groupId, string month, CancellationToken ct);
    Task<JsonElement> Generate(Guid groupId, RentalMonthInput input, CancellationToken ct);
}
public sealed class RentalRuleException(string message, bool conflict = false) : Exception(message)
{ public bool Conflict { get; } = conflict; }
