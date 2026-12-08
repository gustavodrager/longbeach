import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { UnsavedChangesProvider } from '../../components/managementUi'
import { InvestmentMaintenancePage } from './InvestmentMaintenancePage'
import { InvestmentsPage } from './InvestmentsPage'
import { applies, entries } from './maintenance'
import type { ExpenseRow } from './expenses'
import type { Investment, InvestmentOverview } from './investments'

const actor = vi.hoisted(() => ({ canManageStaff: true }))
vi.mock('../auth/authContext', () => ({ useAuth: () => ({ user: { id: 'maintenance-test', roles: ['Manager'], permissions: ['finance:read', 'finance:write'], canManageStaff: actor.canManageStaff } }) }))
const partner = { id: '11111111-1111-1111-1111-111111111111', name: 'Sócio A' }
const invested: Investment = { id: 'inv', description: 'Grelha teste', amount: 1000, investedDate: '2026-11-20', partnerId: partner.id, partnerName: partner.name, category: 'Material', notes: null, status: 'Active', cancellationReason: null, sourceExpenseId: null, version: 3 }
const owed: ExpenseRow = { id: 'owed', description: 'Carnes teste', kind: 'Expense', category: 'Alimentação', beneficiary: '', dueDate: null, expenseDate: '2026-11-10', amount: 600, paidAmount: 0, remainingAmount: 600, status: 'Pending', paidBy: 'Partner', partnerId: partner.id, partnerName: partner.name, teamMemberId: null, reference: null, origin: 'Arena', managed: true, purchaseId: null, version: 2 }
const overview: InvestmentOverview = {
  partners: [partner],
  investments: [invested, { ...invested, id: 'old', description: 'Cancelado teste', status: 'Canceled', cancellationReason: 'Engano' }],
  reimbursements: [owed, { ...owed, id: 'bar', description: 'Compra do bar teste', purchaseId: 'p1', version: 1 }, { ...owed, id: 'paid', description: 'Devolvido teste', paidAmount: 600, remainingAmount: 0, status: 'Paid' }],
}
const response = (value: unknown) => new Response(JSON.stringify(value), { status: 200 })
const mockRequests = () => vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
  const url = String(input)
  if (url.endsWith('/history')) return response([{ at: '2026-12-08T18:00:00Z', actor: 'Dono de teste', action: 'ExpenseUpdated', changes: [{ field: 'amount', before: '500.00', after: '600.00' }, { field: 'description', before: null, after: null }] }])
  if (init?.method && init.method !== 'GET') return response(invested)
  if (url.endsWith('/partner-investments')) return response(overview)
  return response({ expense: owed, payments: [], notes: 'Nota guardada', documentReference: null })
})
const writes = (fetch: ReturnType<typeof mockRequests>) => fetch.mock.calls.filter(([, init]) => init?.method === 'POST').map(([url, init]) => ({ path: String(url).replace(/^.*\/partner-investments\//, ''), body: JSON.parse(String(init!.body)) }))
const clients: QueryClient[] = []
function mount(element = <InvestmentMaintenancePage />, path = '/financeiro/investimentos/manutencao') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } }); clients.push(client)
  const router = createMemoryRouter([{ path: '*', element: <UnsavedChangesProvider>{element}</UnsavedChangesProvider> }], { initialEntries: [path] })
  return render(<QueryClientProvider client={client}><RouterProvider router={router} /></QueryClientProvider>)
}
afterEach(() => { clients.splice(0).forEach(client => client.clear()); actor.canManageStaff = true; vi.restoreAllMocks() })
const table = () => screen.findByRole('table', { name: 'Registros dos sócios' })

it('só permite cada ação onde ela se aplica', () => {
  const rows = entries(overview)
  const ids = (action: keyof typeof applies) => rows.filter(applies[action]).map(row => row.id).sort()
  expect(ids('toInvestment')).toEqual(['owed'])
  expect(ids('toRefund')).toEqual(['inv'])
  expect(ids('cancel')).toEqual(['inv', 'owed'])
})

it('mostra os ativos e filtra por situação e busca', async () => {
  mockRequests(); const user = userEvent.setup(); mount()
  const rows = await table()
  expect(within(rows).getByText('Grelha teste')).toBeVisible()
  expect(within(rows).queryByText('Cancelado teste')).not.toBeInTheDocument()
  expect(within(rows).queryByText('Devolvido teste')).not.toBeInTheDocument()
  await user.selectOptions(screen.getByLabelText('Filtrar por situação'), 'cancelados')
  expect(within(rows).getByText('Cancelado teste')).toBeVisible()
  expect(within(rows).queryByText('Grelha teste')).not.toBeInTheDocument()
  await user.selectOptions(screen.getByLabelText('Filtrar por situação'), 'todos')
  await user.type(screen.getByLabelText('Buscar registro'), 'carnes')
  expect(within(rows).getAllByRole('row')).toHaveLength(2)
})

it('edita um valor a devolver preservando a observação e mostra o histórico', async () => {
  const fetch = mockRequests(); const user = userEvent.setup(); const confirm = vi.spyOn(window, 'confirm'); mount()
  await user.click(within(await table()).getByRole('button', { name: /Carnes teste/ }))
  expect(await screen.findByLabelText('Observação')).toHaveValue('Nota guardada')
  expect(screen.getByRole('button', { name: 'Salvar alterações' })).toBeDisabled()
  await user.clear(screen.getByLabelText('Descrição')); await user.type(screen.getByLabelText('Descrição'), 'Carnes corrigidas')
  await user.click(screen.getByText('Histórico'))
  expect(await screen.findByRole('list', { name: 'Histórico do lançamento' })).toHaveTextContent('Lançamento alterado 08/12/2026, 15:00 · Dono de testevalor: R$ 500,00 → R$ 600,00descrição alterada')
  await user.click(screen.getByRole('button', { name: 'Salvar alterações' }))
  await waitFor(() => expect(writes(fetch)).toEqual([{ path: 'reimbursements/owed/update', body: { version: 2, description: 'Carnes corrigidas', amount: 600, date: '2026-11-10', partnerId: partner.id, category: 'Alimentação', notes: 'Nota guardada' } }]))
  expect(await screen.findByText('Alterações salvas.')).toBeVisible()
  expect(confirm).not.toHaveBeenCalled()
})

it('trava os dados que vêm da compra do Bar', async () => {
  mockRequests(); const user = userEvent.setup(); mount()
  await user.click(within(await table()).getByRole('button', { name: /Compra do bar teste/ }))
  expect(await screen.findByLabelText('Descrição')).toBeDisabled()
  expect(screen.getByLabelText('Valor (R$)')).toBeDisabled()
  expect(screen.getByLabelText('Data')).toBeDisabled()
  expect(screen.getByLabelText('Sócio')).toBeEnabled()
  expect(screen.queryByText('Passar para investimento')).not.toBeInTheDocument()
  expect(screen.queryByText('Cancelar este lançamento')).not.toBeInTheDocument()
})

it('cancela vários de uma vez, cada tipo pelo seu caminho, sem perguntar sobre alterações', async () => {
  const fetch = mockRequests(); const user = userEvent.setup(); const confirm = vi.spyOn(window, 'confirm'); mount()
  await table()
  await user.click(screen.getByLabelText('Selecionar Grelha teste')); await user.click(screen.getByLabelText('Selecionar Carnes teste'))
  await user.click(screen.getByRole('button', { name: 'Cancelar lançamentos (2)' }))
  await user.type(screen.getByLabelText('Motivo do cancelamento'), 'Era pessoal')
  await user.click(screen.getByRole('button', { name: 'Confirmar' }))
  expect(await screen.findByText('2 lançamentos atualizados.')).toBeVisible()
  expect(writes(fetch)).toEqual([{ path: 'inv/cancel', body: { version: 3, reason: 'Era pessoal' } }, { path: 'reimbursements/owed/cancel', body: { version: 2, reason: 'Era pessoal' } }])
  expect(confirm).not.toHaveBeenCalled()
})

it('passa um investimento para a devolver', async () => {
  const fetch = mockRequests(); const user = userEvent.setup(); mount()
  await table(); await user.click(screen.getByLabelText('Selecionar Grelha teste'))
  await user.click(screen.getByRole('button', { name: 'Passar para a devolver (1)' }))
  await user.click(screen.getByRole('button', { name: 'Confirmar' }))
  await waitFor(() => expect(writes(fetch)).toEqual([{ path: 'inv/to-reimbursement', body: { version: 3 } }]))
})

it('cancelar um investimento na tela principal não pergunta sobre alterações não salvas', async () => {
  mockRequests(); const user = userEvent.setup(); const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
  mount(<InvestmentsPage />, '/financeiro/investimentos?acao=ver&registro=inv')
  await user.click(await screen.findByText('Corrigir lançamento'))
  await user.type(screen.getByLabelText('Motivo do cancelamento'), 'Engano')
  await user.click(screen.getByRole('button', { name: 'Cancelar investimento' }))
  expect(await screen.findByText('Investimento cancelado.')).toBeVisible()
  expect(confirm).not.toHaveBeenCalled()
})

it('não abre para quem não é dono', () => {
  actor.canManageStaff = false; const fetch = mockRequests(); mount()
  expect(screen.getByText('Acesso restrito')).toBeVisible(); expect(fetch).not.toHaveBeenCalled()
})
