import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { ReceivablesPage } from './ReceivablesPage'
import { today } from '../../pages/arenaUi'
import type { FinanceEntry, Reservation } from '../arena/types'

const state = vi.hoisted(() => ({ value: {} as Record<string, unknown> }))
vi.mock('../operations/DemoDataProvider', async importOriginal => ({
  ...(await importOriginal<typeof import('../operations/DemoDataProvider')>()),
  useOperations: () => state.value, useOptionalOperations: () => state.value
}))

const shift = (days: number) => { const date = new Date(`${today()}T12:00:00Z`); date.setUTCDate(date.getUTCDate() + days); return date.toISOString().slice(0, 10) }
const entry = (id: string, patch: Partial<FinanceEntry> = {}): FinanceEntry => ({
  id, name: `Lançamento ${id}`, direction: 'Receber', origin: 'Arena', amount: 100, dueDate: shift(10), status: 'Pendente', paidDate: '', notes: '', ...patch
}) as FinanceEntry
const reservation = (id: string, patch: Partial<Reservation> = {}): Reservation => ({
  id, name: `Reserva ${id}`, courtId: 'q1', date: shift(-3), startTime: '18:00', endTime: '19:00', customerName: 'Ana Souza', phone: '', amount: 120, status: 'Confirmada', notes: '', ...patch
}) as Reservation

function setup(patch: Record<string, unknown> = {}) {
  state.value = {
    canRead: () => true, canWrite: () => true, persistenceStatus: 'connected', persistenceMessage: '', dataUpdatedAt: '2026-12-09T12:00:00Z',
    financeEntries: [], reservations: [], enrollments: [], students: [], rentalGroups: [], rentalMonths: [], ...patch
  }
}
const mount = () => render(<MemoryRouter initialEntries={['/financeiro/a-receber']}><ReceivablesPage /></MemoryRouter>)
afterEach(() => { state.value = {} })

const customersFixture = () => setup({
  reservations: [reservation('r1', { customerId: 'c1', customerName: 'Ana Souza' }), reservation('r2', { customerId: 'c2', customerName: 'Bruno Lima' }), reservation('r3', { id: 'r3', customerName: 'Sem lançamento Ltda', amount: 80 })],
  financeEntries: [
    entry('l1', { name: 'Reserva de quadra Ana', sourceKind: 'reservations', sourceId: 'r1', dueDate: shift(-5), amount: 150, origin: 'Locações' }),
    entry('l2', { name: 'Reserva de quadra Bruno', sourceKind: 'reservations', sourceId: 'r2', dueDate: shift(3), amount: 90 }),
    entry('l3', { name: 'Conserto avulso', amount: 40 })
  ]
})

it('mostra os totais, agrupa por cliente e aponta o atraso', () => {
  customersFixture(); mount()
  const totals = screen.getByRole('region', { name: 'Resumo do a receber' })
  expect(totals).toHaveTextContent('R$ 280,00'); expect(totals).toHaveTextContent('3 lançamentos')
  expect(within(totals).getByText('Vencido').parentElement).toHaveTextContent('R$ 150,00')
  expect(within(totals).getByText('A vencer em 7 dias').parentElement).toHaveTextContent('R$ 90,00')
  const groups = screen.getAllByRole('region', { name: /^Cliente / })
  expect(groups.map(group => group.getAttribute('aria-label'))).toEqual(['Cliente Ana Souza', 'Cliente Bruno Lima'])
  expect(within(groups[0]).getByRole('link', { name: 'Ana Souza' })).toHaveAttribute('href', '/clientes/c1')
  expect(groups[0]).toHaveTextContent('5 dias de atraso'); expect(groups[0]).toHaveTextContent('R$ 150,00 vencido')
  expect(within(groups[0]).getByRole('link', { name: 'Reserva de quadra Ana' })).toHaveAttribute('href', expect.stringContaining('/financeiro/l1'))
  expect(within(groups[0]).getByRole('link', { name: 'Registrar recebimento →' })).toBeInTheDocument()
})

it('lista o que não tem cliente e as reservas sem lançamento, com o atalho para criar', () => {
  customersFixture(); mount()
  const noCustomer = screen.getByRole('list', { name: 'Lançamentos sem cliente' })
  expect(within(noCustomer).getByText('Conserto avulso')).toBeInTheDocument()
  const unbilled = screen.getByRole('list', { name: 'Reservas sem lançamento' })
  expect(within(unbilled).getByText('Sem lançamento Ltda')).toBeInTheDocument()
  expect(within(unbilled).getByRole('link', { name: 'Criar lançamento →' })).toHaveAttribute('href', '/financeiro/novo?origin=Arena&source=r3&sourceKind=reservations')
})

it('filtra por situação e mantém os totais gerais', async () => {
  customersFixture(); const user = userEvent.setup(); mount()
  await user.selectOptions(screen.getByLabelText('Situação'), 'overdue')
  expect(screen.getAllByRole('region', { name: /^Cliente / })).toHaveLength(1)
  expect(screen.getByRole('region', { name: 'Cliente Ana Souza' })).toBeInTheDocument()
  expect(screen.queryByRole('region', { name: 'Cliente Bruno Lima' })).not.toBeInTheDocument()
  expect(screen.getByRole('region', { name: 'Resumo do a receber' })).toHaveTextContent('R$ 280,00')
})

it('avisa quando nenhum lançamento corresponde aos filtros', async () => {
  customersFixture(); const user = userEvent.setup(); mount()
  await user.type(screen.getByLabelText('Buscar'), 'inexistente')
  expect(await screen.findByText('Nenhum lançamento corresponde aos filtros.')).toBeInTheDocument()
})

it('mostra o estado vazio quando não há nada a receber', () => {
  setup(); mount()
  expect(screen.getByText('Nada a receber no momento.')).toBeInTheDocument()
  expect(screen.getByRole('region', { name: 'Resumo do a receber' })).toHaveTextContent('R$ 0,00')
})

it('sem permissão de escrita não oferece registrar nem criar', () => {
  customersFixture(); state.value = { ...state.value, canWrite: () => false }; mount()
  expect(screen.queryByRole('link', { name: 'Registrar recebimento →' })).not.toBeInTheDocument()
  expect(screen.queryByRole('link', { name: 'Criar lançamento →' })).not.toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Reserva de quadra Ana' })).toBeInTheDocument()
})

it('sem permissão de leitura mostra acesso restrito', () => {
  setup({ canRead: () => false }); mount()
  expect(screen.getByRole('heading', { name: 'Acesso restrito' })).toBeInTheDocument()
})

it('mostra carregando e erro de carga', () => {
  setup({ persistenceStatus: 'connecting', dataUpdatedAt: null }); const first = mount()
  expect(screen.getByRole('status')).toHaveTextContent('Carregando lançamentos…'); first.unmount()
  setup({ persistenceStatus: 'error', persistenceMessage: 'Falha ao carregar.' }); mount()
  expect(screen.getByRole('alert')).toHaveTextContent('Falha ao carregar.')
})
