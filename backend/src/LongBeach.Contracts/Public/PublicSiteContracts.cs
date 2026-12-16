namespace LongBeach.Contracts.Public;

// Superfície pública e somente de leitura do site da arena (ADR-031). Cada campo é listado de
// propósito: nada de nomes, telefones, identificadores, observações, custos ou estoque.

/// <summary>State: free | class | reserved | blocked. Somente "free" pode ser oferecido para locação.</summary>
public sealed record PublicSegment(string Start, string End, string State);

/// <summary>Valores de locação do cadastro da quadra. Ausente quando o dono não informou nenhum.</summary>
public sealed record PublicRental(decimal? HourlyAmount, decimal? WeekendPackageAmount, int? WeekendPackageHours, string? WeekendPackageLatestEndTime);

/// <summary>Status: open | maintenance | pending (agenda ainda não conferida pela equipe).</summary>
public sealed record PublicCourtAgenda(string Name, string Sport, string Status, string OpeningTime, string ClosingTime, IReadOnlyList<PublicSegment> Segments, PublicRental? Rental = null);
public sealed record PublicAgendaDay(string Date, IReadOnlyList<PublicCourtAgenda> Courts);
public sealed record PublicAgendaResponse(DateTimeOffset UpdatedAtUtc, string Today, IReadOnlyList<PublicAgendaDay> Days);

/// <summary>OpenSpots só existe quando a turma tem limite de alunos; sem limite, a vaga é combinada com a equipe.</summary>
public sealed record PublicClass(int WeekDay, string StartTime, string EndTime, string Sport, string Court, bool Personal, int? OpenSpots, bool Full);
public sealed record PublicClassesResponse(DateTimeOffset UpdatedAtUtc, IReadOnlyList<PublicClass> Classes);

public sealed record PublicMenuItem(string Name, decimal Price, string Unit);
public sealed record PublicMenuCategory(string Name, IReadOnlyList<PublicMenuItem> Items);
public sealed record PublicMenuResponse(DateTimeOffset UpdatedAtUtc, IReadOnlyList<PublicMenuCategory> Categories);
