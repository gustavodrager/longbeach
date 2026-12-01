import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { InvestmentsPage, partnerTotals } from './InvestmentsPage'
import { today } from '../../pages/arenaUi'
import type { ExpenseDetail, ExpenseList, ExpenseOptions, ExpenseRow } from './expenses'

const actor = vi.hoisted(() => ({ roles: ['Manager'], permissions: ['finance:read', 'finance:write'] }))
vi.mock('../auth/authContext', () => ({ useAuth: () => ({ user: { id: 'investments-test', roles: actor.roles, permissions: actor.permissions } }) }))
const day = today()
const first = { id: '11111111-1111-1111-1111-111111111111', name: 'Sócio A' }
const second = { id: '44444444-4444-4444-4444-444444444444', name: 'Sócio B' }
const base: ExpenseRow = { id: '22222222-2222-2222-2222-222222222222', description: 'Bolas teste', kind: 'Expense', category: 'Material', beneficiary: '', dueDate: null, expenseDate: '2026-11-10', amount: 600, paidAmount: 0, remainingAmount: 600, status: 'Pending', paidBy: 'Partner', partnerId: first.id, partnerName: first.name, teamMemberId: null, reference: null, origin: 'Arena', managed: true, purchaseId: null, version: 1 }
const rows: ExpenseRow[] = [
  base,
  { ...base, id: 'returned', description: 'Suplemento teste', category: 'Suplementos', expenseDate: '2026-11-20', amount: 300, paidAmount: 300, remainingAmount: 0, status: 'Paid', partnerId: second.id, partnerName: second.name },
  { ...base, id: 'canceled', description: 'Cancelado teste', amount: 999, status: 'Canceled', remainingAmount: 0 },
]
const list = (items: ExpenseRow[], page = 1, total = items.length, pageSize = 100): ExpenseList => ({ items, summary: { outstandingAmount: 600, partnerAmount: 600, overdueAmount: 0, outstandingCount: 1 }, page, pageSize, total, today: day })
const options: ExpenseOptions = { partners: [first, second], team: [], attachmentSupport: false }
const detail: ExpenseDetail = { expense: base, payments: [], notes: '', documentReference: '' }
const response = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status })
const clients: QueryClient[] = []
function mount(path = '/financeiro/investimentos') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } }); clients.push(client)
  return render(<QueryClientProvider client={client}><MemoryRouter initialEntries={[path]}><InvestmentsPage /></MemoryRouter></QueryClientProvider>)
}
function mockRequests(handler?: (url: string, init?: RequestInit) => Response | undefined) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input)
    const handled = handler?.(url, init); if (handled) return handled
    if (url.includes('/attachments')) return response([])
    if (url.endsWith('/options')) return response(options)
    if (url.includes('/expenses?')) return response(list(rows))
    return response(detail)
  })
}
afterEach(() => { clients.splice(0).forEach(client => client.clear()); actor.roles = ['Manager']; actor.permissions = ['finance:read', 'finance:write']; vi.restoreAllMocks() })

it('soma por sócio o investido e o que falta devolver, sem contar cancelados', () => {
  expect(partnerTotals(rows)).toEqual([
    { name: 'Sócio A', invested: 600, returned: 0, pending: 600 },
    { name: 'Sócio B', invested: 300, returned: 300, pending: 0 },
  ])
})

it('lista somente investimentos de sócios, com total por sócio e situação da devolução', async () => {
  const fetch = mockRequests(); mount()
  const summary = await screen.findByRole('region', { name: 'Total por sócio' })
  expect(summary).toHaveTextContent('Sócio AR$ 600,00R$ 600,00 a devolver')
  expect(summary).toHaveTextContent('Sócio BR$ 300,00Nada a devolver')
  const table = screen.getByRole('table', { name: 'Investimentos dos sócios' })
  const lines = within(table).getAllByRole('row').slice(1)
  expect(lines[0]).toHaveTextContent('Suplemento teste'); expect(lines[0]).toHaveTextContent('Devolvido')
  expect(lines[1]).toHaveTextContent('Bolas teste'); expect(lines[1]).toHaveTextContent('A devolver')
  expect(within(lines[1]).getByRole('button', { name: 'Marcar devolvido Bolas teste' })).toBeVisible()
  expect(within(lines[2]).getByText('Cancelado')).toBeVisible()
  const request = new URL(String(fetch.mock.calls[0][0]), 'http://localhost')
  expect(request.searchParams.get('filter')).toBe('Partners'); expect(request.searchParams.get('state')).toBe('All')
})

it('busca todas as páginas para não perder investimentos no total', async () => {
  const fetch = mockRequests(url => url.includes('/expenses?') ? response(url.includes('page=2') ? list([rows[1]], 2, 2, 1) : list([rows[0]], 1, 2, 1)) : undefined)
  mount()
  const summary = await screen.findByRole('region', { name: 'Total por sócio' })
  expect(summary).toHaveTextContent('Sócio A'); expect(summary).toHaveTextContent('Sócio B')
  expect(fetch.mock.calls.filter(([input]) => String(input).includes('/expenses?'))).toHaveLength(2)
})

it('registra um investimento pago pelo sócio escolhido', async () => {
  const fetch = mockRequests(); const user = userEvent.setup(); mount()
  await user.click(await screen.findByRole('button', { name: 'Novo investimento' }))
  await user.type(await screen.findByLabelText('O que foi comprado'), 'Raquetes teste')
  await user.selectOptions(screen.getByLabelText('Categoria'), 'Suplementos')
  await user.type(screen.getByLabelText('Valor (R$)'), '150')
  await user.selectOptions(screen.getByLabelText('Quem pagou'), second.id)
  await user.click(screen.getByRole('button', { name: 'Salvar investimento' }))
  await waitFor(() => expect(fetch.mock.calls.some(([, init]) => init?.method === 'PUT')).toBe(true))
  const [, init] = fetch.mock.calls.find(([, value]) => value?.method === 'PUT')!
  expect(JSON.parse(String(init!.body))).toMatchObject({ description: 'Raquetes teste', category: 'Suplementos', kind: 'Expense', paidBy: 'Partner', partnerId: second.id, amount: 150, dueDate: null, expenseDate: day })
  expect(await screen.findByText('Investimento registrado.')).toBeVisible()
})

it('restringe a página ao atendente mesmo com claims financeiras antigas', async () => {
  actor.roles = ['Operations']; actor.permissions = ['finance:read', 'finance:write']; const fetch = mockRequests(); mount()
  expect(screen.getByText('Acesso restrito')).toBeInTheDocument()
  expect(fetch).not.toHaveBeenCalled()
  expect(screen.queryByRole('button', { name: 'Novo investimento' })).not.toBeInTheDocument()
})
