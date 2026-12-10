using LongBeach.Contracts.Portal;
namespace LongBeach.Application.Portal;
public interface IPortalTabs
{
    /// <summary>Comandas abertas em que o usuário é o responsável vinculado.</summary>
    Task<IReadOnlyList<PortalBarTab>> Open(Guid user, CancellationToken ct);
}
