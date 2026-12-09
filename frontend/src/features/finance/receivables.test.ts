import { buildReceivables, filterLines, type ReceivablesInput } from './receivables'
import type { Enrollment, FinanceEntry, Reservation } from '../arena/types'
import type { RentalGroup, RentalMonth } from '../arena/rentals'
import type { Student } from '../operations/DemoDataProvider'

const today = '2026-12-09'
const entry = (id: string, patch: Partial<FinanceEntry> = {}): FinanceEntry => ({
  id, name: `Lançamento ${id}`, direction: 'Receber', origin: 'Arena', amount: 100, dueDate: '2026-12-20', status: 'Pendente', paidDate: '', notes: '', ...patch
}) as FinanceEntry
const reservation = (id: string, patch: Partial<Reservation> = {}): Reservation => ({
  id, name: `Reserva ${id}`, courtId: 'q1', date: '2026-12-01', startTime: '18:00', endTime: '19:00', customerName: 'Ana Souza', phone: '', amount: 120, status: 'Confirmada', notes: '', ...patch
}) as Reservation
const empty: ReceivablesInput = { financeEntries: [], reservations: [], enrollments: [], students: [], rentalGroups: [], rentalMonths: [] }
const build = (patch: Partial<ReceivablesInput>) => buildReceivables({ ...empty, ...patch }, today)

it('classifica vencido, a vencer em 7 dias e o restante pelo vencimento em relação a hoje', () => {
  const view = build({ financeEntries: [
    entry('ontem', { dueDate: '2026-12-08', amount: 10 }), entry('hoje', { dueDate: '2026-12-09', amount: 20 }),
    entry('mais7', { dueDate: '2026-12-16', amount: 40 }), entry('mais8', { dueDate: '2026-12-17', amount: 80 })
  ] })
  const lines = Object.fromEntries(view.withoutCustomer.map(item => [item.entry.id, item]))
  expect(lines.ontem).toMatchObject({ overdue: true, dueSoon: false, daysLate: 1 })
  expect(lines.hoje).toMatchObject({ overdue: false, dueSoon: true, daysLate: 0 })
  expect(lines.mais7).toMatchObject({ overdue: false, dueSoon: true })
  expect(lines.mais8).toMatchObject({ overdue: false, dueSoon: false })
  expect(view.totals).toEqual({ open: 150, overdue: 10, dueSoon: 60, count: 4, overdueCount: 1 })
})

it('só considera lançamentos a receber e pendentes', () => {
  const view = build({ financeEntries: [
    entry('a', { direction: 'Pagar' }), entry('b', { status: 'Pago', paidDate: '2026-12-01' }), entry('c', { status: 'Cancelado' }), entry('d')
  ] })
  expect(view.totals.count).toBe(1); expect(view.withoutCustomer.map(item => item.entry.id)).toEqual(['d'])
})

it('soma em centavos para não acumular erro de ponto flutuante', () => {
  const view = build({ financeEntries: [entry('a', { amount: 0.1 }), entry('b', { amount: 0.2 })] })
  expect(view.totals.open).toBe(0.3)
})

it('agrupa por cliente reunindo reserva, matrícula e mensalidade do mesmo cadastro', () => {
  const students = [{ id: 's1', name: 'Ana Souza', customerId: 'c1' }] as Student[]
  const enrollments = [{ id: 'e1', studentId: 's1', classId: 'k', name: 'Matrícula', startDate: '2026-01-01', status: 'Ativa', monthlyAmount: 300 }] as Enrollment[]
  const rentalGroups = [{ id: 'g1', name: 'Grupo da quinta', organizerId: 'm1', members: [{ id: 'm1', name: 'Ana Souza', customerId: 'c1', phone: '', status: 'Ativo' }] }] as unknown as RentalGroup[]
  const rentalMonths = [{ id: 'rm1', rentalGroupId: 'g1', month: '2026-12' }] as RentalMonth[]
  const view = build({
    students, enrollments, rentalGroups, rentalMonths, reservations: [reservation('r1', { customerId: 'c1' }), reservation('r2', { customerId: 'c2', customerName: 'Bruno Lima' })],
    financeEntries: [
      entry('l1', { sourceKind: 'reservations', sourceId: 'r1', dueDate: '2026-12-05', amount: 120 }),
      entry('l2', { sourceKind: 'enrollments', sourceId: 'e1', dueDate: '2026-12-25', amount: 300 }),
      entry('l3', { sourceKind: 'rentalMonths', sourceId: 'rm1', dueDate: '2026-12-10', amount: 500 }),
      entry('l4', { sourceKind: 'reservations', sourceId: 'r2', dueDate: '2026-12-30', amount: 90 })
    ]
  })
  expect(view.groups.map(group => group.name)).toEqual(['Ana Souza', 'Bruno Lima'])
  const ana = view.groups[0]
  expect(ana).toMatchObject({ customerId: 'c1', registered: true, total: 920, overdueTotal: 120, oldestDue: '2026-12-05' })
  expect(ana.lines.map(item => item.entry.id)).toEqual(['l1', 'l3', 'l2'])
  expect(view.groups[1]).toMatchObject({ customerId: 'c2', total: 90, overdueTotal: 0 })
  expect(view.withoutCustomer).toHaveLength(0)
})

it('ordena os clientes pelo valor vencido e depois pelo total', () => {
  const view = build({
    reservations: [reservation('a', { customerId: 'ca', customerName: 'A' }), reservation('b', { customerId: 'cb', customerName: 'B' }), reservation('c', { customerId: 'cc', customerName: 'C' })],
    financeEntries: [
      entry('1', { sourceKind: 'reservations', sourceId: 'a', amount: 500, dueDate: '2026-12-30' }),
      entry('2', { sourceKind: 'reservations', sourceId: 'b', amount: 50, dueDate: '2026-12-01' }),
      entry('3', { sourceKind: 'reservations', sourceId: 'c', amount: 80, dueDate: '2026-12-01' })
    ]
  })
  expect(view.groups.map(group => group.name)).toEqual(['C', 'B', 'A'])
})

it('agrupa pelo nome normalizado quando o cadastro não tem cliente vinculado', () => {
  const view = build({
    reservations: [reservation('a', { customerName: 'Carlos  Dias' }), reservation('b', { customerName: 'carlos dias' })],
    financeEntries: [entry('1', { sourceKind: 'reservations', sourceId: 'a' }), entry('2', { sourceKind: 'reservations', sourceId: 'b' })]
  })
  expect(view.groups).toHaveLength(1); expect(view.groups[0]).toMatchObject({ registered: false, customerId: null, total: 200 })
})

it('manda para "sem cliente" o lançamento sem origem, de origem sem cliente ou com origem ausente', () => {
  const view = build({ financeEntries: [
    entry('sem-origem'), entry('manutencao', { sourceKind: 'maintenance', sourceId: 'x' }), entry('sumiu', { sourceKind: 'reservations', sourceId: 'nao-existe' })
  ] })
  expect(view.groups).toHaveLength(0); expect(view.withoutCustomer).toHaveLength(3)
})

it('lista reservas com valor, já ocorridas e sem lançamento ativo', () => {
  const view = build({
    reservations: [
      reservation('sem-lancamento', { date: '2026-12-02' }), reservation('com-lancamento', { date: '2026-12-02' }),
      reservation('cancelada', { status: 'Cancelada' }), reservation('bloqueio', { status: 'Bloqueio' }), reservation('futura', { date: '2026-12-20' }),
      reservation('gratis', { amount: 0 }), reservation('mensalista', { rentalGroupId: 'g1' }), reservation('lancamento-cancelado', { date: '2026-11-30' })
    ],
    financeEntries: [
      entry('l1', { sourceKind: 'reservations', sourceId: 'com-lancamento' }),
      entry('l2', { sourceKind: 'reservations', sourceId: 'lancamento-cancelado', status: 'Cancelado' })
    ]
  })
  expect(view.unbilled.map(item => item.id)).toEqual(['lancamento-cancelado', 'sem-lancamento'])
})

describe('filterLines', () => {
  const view = build({ financeEntries: [
    entry('a', { name: 'Mensalidade Ana', dueDate: '2026-12-01', origin: 'Escola' }), entry('b', { name: 'Reserva Bruno', dueDate: '2026-12-12', origin: 'Locações' }), entry('c', { name: 'Reserva Caio', dueDate: '2026-12-30' })
  ] })
  const lines = view.withoutCustomer
  it('filtra por situação', () => {
    expect(filterLines(lines, { range: 'overdue', origin: '', query: '' }).map(item => item.entry.id)).toEqual(['a'])
    expect(filterLines(lines, { range: 'soon', origin: '', query: '' }).map(item => item.entry.id)).toEqual(['b'])
    expect(filterLines(lines, { range: '', origin: '', query: '' })).toHaveLength(3)
  })
  it('filtra por origem e por texto sem diferenciar maiúsculas', () => {
    expect(filterLines(lines, { range: '', origin: 'Escola', query: '' }).map(item => item.entry.id)).toEqual(['a'])
    expect(filterLines(lines, { range: '', origin: '', query: ' RESERVA ' }).map(item => item.entry.id)).toEqual(['b', 'c'])
  })
})
