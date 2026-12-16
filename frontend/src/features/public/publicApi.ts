// Leitura anônima do site da arena. Não usa o cliente autenticado: uma falha aqui nunca
// renova, expira nem altera a sessão da equipe.
const API_URL = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '')

export type SegmentState = 'free' | 'class' | 'reserved' | 'blocked'
export type PublicSegment = { start: string; end: string; state: SegmentState }
export type PublicRental = { hourlyAmount: number | null; weekendPackageAmount: number | null; weekendPackageHours: number | null; weekendPackageLatestEndTime: string | null }
export type PublicCourtAgenda = { name: string; sport: string; status: 'open' | 'maintenance' | 'pending'; openingTime: string; closingTime: string; segments: PublicSegment[]; rental?: PublicRental | null }
export type PublicAgendaDay = { date: string; courts: PublicCourtAgenda[] }
export type PublicAgenda = { updatedAtUtc: string; today: string; days: PublicAgendaDay[] }

export type PublicClass = { weekDay: number; startTime: string; endTime: string; sport: string; court: string; personal: boolean; openSpots: number | null; full: boolean }
export type PublicClasses = { updatedAtUtc: string; classes: PublicClass[] }

export type PublicMenuItem = { name: string; price: number; unit: string }
export type PublicMenuCategory = { name: string; items: PublicMenuItem[] }
export type PublicMenu = { updatedAtUtc: string; categories: PublicMenuCategory[] }

export class PublicSiteError extends Error {}

async function read<T>(path: string, signal?: AbortSignal): Promise<T> {
  let response: Response
  try { response = await fetch(`${API_URL}/api/v1/public/${path}`, { signal, credentials: 'omit', headers: { Accept: 'application/json' } }) }
  catch { throw new PublicSiteError('Sem conexão no momento.') }
  if (response.status === 429) throw new PublicSiteError('Muitas consultas seguidas. Tente de novo em instantes.')
  if (!response.ok) throw new PublicSiteError('Não foi possível carregar agora.')
  try { return await response.json() as T } catch { throw new PublicSiteError('Não foi possível carregar agora.') }
}

// A arena tem uma quadra só: "Quadra 1" vira "Quadra". Só mexe quando todas as respostas trazem um único nome genérico;
// com duas quadras, ou nomes próprios (por exemplo "Quadra Central"), os nomes ficam como cadastrados.
const genericCourt = /^quadra(\s+\d+)?$/i
const onlyCourt = (names: string[]) => {
  const unique = new Set(names)
  return unique.size === 1 && genericCourt.test([...unique][0].trim()) ? 'Quadra' : null
}

export const getPublicAgenda = (signal?: AbortSignal) => read<PublicAgenda>('agenda?days=7', signal).then(value => {
  if (!Array.isArray(value?.days)) throw new PublicSiteError('Não foi possível carregar agora.')
  const name = onlyCourt(value.days.flatMap(day => Array.isArray(day.courts) ? day.courts.map(court => court.name) : []))
  return name ? { ...value, days: value.days.map(day => ({ ...day, courts: day.courts.map(court => ({ ...court, name })) })) } : value
})
export const getPublicClasses = (signal?: AbortSignal) => read<PublicClasses>('classes', signal).then(value => {
  if (!Array.isArray(value?.classes)) throw new PublicSiteError('Não foi possível carregar agora.')
  const name = onlyCourt(value.classes.map(lesson => lesson.court))
  return name ? { ...value, classes: value.classes.map(lesson => ({ ...lesson, court: name })) } : value
})
export const getPublicMenu = (signal?: AbortSignal) => read<PublicMenu>('bar-menu', signal).then(value => {
  if (!Array.isArray(value?.categories)) throw new PublicSiteError('Não foi possível carregar agora.')
  return value
})
