import type { PublicRental, PublicSegment } from './publicApi'

export const weekdayNames = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado']
/** A semana da arena começa na segunda; o servidor usa 0 para domingo. */
export const weekOrder = [1, 2, 3, 4, 5, 6, 0]

const minutes = (time: string) => { const [h, m] = time.split(':').map(Number); return h * 60 + m }

export function duration(start: string, end: string) {
  const total = minutes(end) - minutes(start)
  const hours = Math.floor(total / 60), rest = total % 60
  return hours === 0 ? `${rest} min` : rest === 0 ? `${hours} h` : `${hours} h ${rest} min`
}

/** Dia civil a partir de "aaaa-mm-dd", sem depender do fuso do aparelho. */
export function dayOf(date: string) {
  const [year, month, day] = date.split('-').map(Number)
  const weekDay = new Date(Date.UTC(year, month - 1, day, 12)).getUTCDay()
  return { weekDay, day, month }
}

export function dayLabel(date: string, today: string) {
  const { weekDay, day, month } = dayOf(date)
  const short = weekdayNames[weekDay].slice(0, 3)
  return { top: date === today ? 'Hoje' : short, bottom: `${String(day).padStart(2, '0')}/${String(month).padStart(2, '0')}` }
}

export function dayTitle(date: string, today: string) {
  const { weekDay, day, month } = dayOf(date)
  return `${date === today ? 'Hoje, ' : ''}${weekdayNames[weekDay].toLowerCase()}, ${String(day).padStart(2, '0')}/${String(month).padStart(2, '0')}`
}

export const freeWindows = (segments: PublicSegment[]) => segments.filter(segment => segment.state === 'free')

export const money = (value: number) => value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

/** "07:00" lido como "7h"; "18:30" como "18h30". */
export function spoken(time: string) {
  const [h, m] = time.split(':').map(Number)
  return m === 0 ? `${h}h` : `${h}h${String(m).padStart(2, '0')}`
}

/** "quarta, 16/12" */
export function dayShort(date: string) {
  const { weekDay, day, month } = dayOf(date)
  return `${weekdayNames[weekDay].toLowerCase()}, ${String(day).padStart(2, '0')}/${String(month).padStart(2, '0')}`
}

/** "R$ 100" quando o valor é inteiro, "R$ 18,50" quando não. */
export const price = (value: number) => value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: Number.isInteger(value) ? 0 : 2 })

/** O esporte "A confirmar" é marcador interno de cadastro e não deve aparecer ao público. */
export const sportLabel = (sport: string) => /^a confirmar$/i.test(sport.trim()) ? '' : sport

export type RentalLine = { label: string; value: string; detail?: string }
export function rentalLines(rental: PublicRental | null | undefined): RentalLine[] {
  if (!rental) return []
  const lines: RentalLine[] = []
  if (rental.hourlyAmount) lines.push({ label: 'Avulso', value: `${price(rental.hourlyAmount)} por hora` })
  if (rental.weekendPackageAmount && rental.weekendPackageHours)
    lines.push({ label: 'Sábado ou domingo', value: `${price(rental.weekendPackageAmount)} por ${rental.weekendPackageHours} h`, detail: rental.weekendPackageLatestEndTime ? `saída até ${spoken(rental.weekendPackageLatestEndTime)}` : undefined })
  return lines
}
