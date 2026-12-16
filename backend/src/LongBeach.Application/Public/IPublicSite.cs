using LongBeach.Contracts.Public;

namespace LongBeach.Application.Public;

public interface IPublicSite
{
    Task<PublicAgendaResponse> Agenda(int days, CancellationToken ct);
    Task<PublicClassesResponse> Classes(CancellationToken ct);
    Task<PublicMenuResponse> Menu(CancellationToken ct);
}
