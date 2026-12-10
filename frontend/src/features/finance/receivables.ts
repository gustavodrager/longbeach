import type { Enrollment, FinanceEntry, Reservation } from '../arena/types'
import type { RentalGroup, RentalMonth } from '../arena/rentals'
import type { Student } from '../operations/DemoDataProvider'

/**
 * A receber e inadimplência por cliente (ADR-029, T3). O lançamento não guarda o cliente: ele é derivado da origem
 * (reserva, matrícula ou mensalidade do grupo), do mesmo modo que o restante do app. Vencido é lançamento a receber,
 * pendente, com vencimento anterior a hoje; não há juros nem multa.
 */
export type ReceivablesInput = {
  financeEntries: FinanceEntry[]; reservations: Reservation[]; enrollments: Enrollment[]
  students: Student[]; rentalGroups: RentalGroup[]; rentalMonths: RentalMonth[]
}
export type ReceivableLine = { entry: FinanceEntry; overdue: boolean; dueSoon: boolean; daysLate: number }
export type ReceivableGroup = {
  key: string; customerId: string | null; name: string; registered: boolean
  total: number; overdueTotal: number; oldestDue: string; lines: ReceivableLine[]
}
export type UnbilledReservation = { id: string; name: string; customerName: string; customerId: string | null; date: string; amount: number }
export type ReceivablesTotals = { open: number; overdue: number; dueSoon: number; count: number; overdueCount: number }
export type ReceivablesView = { totals: ReceivablesTotals; groups: ReceivableGroup[]; withoutCustomer: ReceivableLine[]; unbilled: UnbilledReservation[] }

export const dueSoonDays = 7
const billableReservation = new Set(['Confirmada', 'Chegou', 'Concluída'])
const dayNumber = (value: string) => { const [year, month, day] = value.split('-').map(Number); return Date.UTC(year, month - 1, day) / 86_400_000 }
const cents = (value: number) => Math.round(value * 100)
const money = (value: number) => value / 100
const normalizeName = (value: string) => value.trim().replace(/\s+/g, ' ').toLocaleLowerCase('pt-BR')

type Owner = { customerId: string | null; name: string }

function ownerOf(entry: FinanceEntry, input: ReceivablesInput): Owner | null {
  if (!entry.sourceId || !entry.sourceKind) return null
  if (entry.sourceKind === 'reservations') {
    const reservation = input.reservations.find(item => item.id === entry.sourceId)
    return reservation ? { customerId: reservation.customerId ?? null, name: reservation.customerName || reservation.name } : null
  }
  if (entry.sourceKind === 'enrollments') {
    const enrollment = input.enrollments.find(item => item.id === entry.sourceId)
    const student = enrollment && input.students.find(item => item.id === enrollment.studentId)
    return student ? { customerId: student.customerId ?? null, name: student.name } : null
  }
  if (entry.sourceKind === 'rentalMonths') {
    const month = input.rentalMonths.find(item => item.id === entry.sourceId)
    const group = month && input.rentalGroups.find(item => item.id === month.rentalGroupId)
    if (!group) return null
    const organizer = group.members.find(member => member.id === group.organizerId)
    return { customerId: organizer?.customerId ?? null, name: organizer?.name || group.name }
  }
  return null
}

export function buildReceivables(input: ReceivablesInput, today: string): ReceivablesView {
  const todayNumber = dayNumber(today)
  const lines: { line: ReceivableLine; owner: Owner | null }[] = input.financeEntries
    .filter(entry => entry.direction === 'Receber' && entry.status === 'Pendente')
    .map(entry => {
      const due = dayNumber(entry.dueDate)
      const overdue = due < todayNumber
      return { owner: ownerOf(entry, input), line: { entry, overdue, dueSoon: !overdue && due - todayNumber <= dueSoonDays, daysLate: overdue ? todayNumber - due : 0 } }
    })
  const grouped = new Map<string, ReceivableGroup & { totalCents: number; overdueCents: number }>()
  const withoutCustomer: ReceivableLine[] = []
  for (const { line, owner } of lines) {
    if (!owner) { withoutCustomer.push(line); continue }
    const key = owner.customerId ? `c:${owner.customerId}` : `n:${normalizeName(owner.name)}`
    const group = grouped.get(key) ?? { key, customerId: owner.customerId, name: owner.name, registered: owner.customerId !== null, total: 0, overdueTotal: 0, oldestDue: line.entry.dueDate, lines: [], totalCents: 0, overdueCents: 0 }
    group.lines.push(line); group.totalCents += cents(line.entry.amount)
    if (line.overdue) group.overdueCents += cents(line.entry.amount)
    if (line.entry.dueDate < group.oldestDue) group.oldestDue = line.entry.dueDate
    grouped.set(key, group)
  }
  const groups = [...grouped.values()].map(({ totalCents, overdueCents, ...group }) => ({
    ...group, total: money(totalCents), overdueTotal: money(overdueCents), lines: [...group.lines].sort(byDue)
  })).sort((a, b) => b.overdueTotal - a.overdueTotal || b.total - a.total || a.name.localeCompare(b.name, 'pt-BR'))
  const sum = (items: ReceivableLine[]) => money(items.reduce((total, item) => total + cents(item.entry.amount), 0))
  const all = lines.map(item => item.line)
  const totals: ReceivablesTotals = {
    open: sum(all), overdue: sum(all.filter(item => item.overdue)), dueSoon: sum(all.filter(item => item.dueSoon)),
    count: all.length, overdueCount: all.filter(item => item.overdue).length
  }
  const billed = new Set(input.financeEntries.filter(entry => entry.sourceKind === 'reservations' && entry.sourceId && entry.status !== 'Cancelado').map(entry => entry.sourceId))
  const unbilled = input.reservations
    .filter(item => item.amount > 0 && billableReservation.has(item.status) && !item.rentalGroupId && item.date <= today && !billed.has(item.id))
    .map(item => ({ id: item.id, name: item.name, customerName: item.customerName, customerId: item.customerId ?? null, date: item.date, amount: item.amount }))
    .sort((a, b) => a.date.localeCompare(b.date))
  return { totals, groups, withoutCustomer: withoutCustomer.sort(byDue), unbilled }
}

const byDue = (a: ReceivableLine, b: ReceivableLine) => a.entry.dueDate.localeCompare(b.entry.dueDate) || a.entry.name.localeCompare(b.entry.name, 'pt-BR')

/** Aplica os filtros da tela sobre uma visão já calculada, sem alterar os totais gerais. */
export type ReceivablesFilter = { range: '' | 'overdue' | 'soon'; origin: string; query: string }
export function filterLines(lines: ReceivableLine[], filter: ReceivablesFilter) {
  const query = normalizeName(filter.query)
  return lines.filter(item => (filter.range === '' || (filter.range === 'overdue' ? item.overdue : item.dueSoon))
    && (!filter.origin || item.entry.origin === filter.origin)
    && (!query || normalizeName(`${item.entry.name} ${item.entry.notes}`).includes(query)))
}
