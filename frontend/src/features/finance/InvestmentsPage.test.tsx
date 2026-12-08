import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { InvestmentsPage } from './InvestmentsPage'
import { parseImport, partnerTotals, type Investment, type InvestmentOverview } from './investments'
import { today } from '../../pages/arenaUi'
import type { ExpenseDetail, ExpenseRow } from './expenses'

const actor = vi.hoisted(() => ({ canManageStaff: true }))
vi.mock('../auth/authContext', () => ({ useAuth: () => ({ user: { id: 'investments-test', roles: ['Manager'], permissions: ['finance:read', 'finance:write'], canManageStaff: actor.canManageStaff } }) }))
const day = today()
const first = { id: '11111111-1111-1111-1111-111111111111', name: 'Sócio A' }
const second = { id: '44444444-4444-4444-4444-444444444444', name: 'Sócio B' }
const owed: ExpenseRow = { id: '22222222-2222-2222-2222-222222222222', description: 'Carnes teste', kind: 'Expense', category: 'Alimentação', beneficiary: '', dueDate: null, expenseDate: '2026-11-10', amount: 600, paidAmount: 0, remainingAmount: 600, status: 'Pending', paidBy: 'Partner', partnerId: first.id, partnerName: first.name, teamMemberId: null, reference: null, origin: 'Arena', managed: true, purchaseId: null, version: 1 }
const invested: Investment = { id: '33333333-3333-3333-3333-333333333333', description: 'Grelha teste', amount: 1000, investedDate: '2026-11-20', partnerId: first.id, partnerName: first.name, category: 'Material', notes: null, status: 'Active', cancellationReason: null, sourceExpenseId: null, version: 1 }
const overview: InvestmentOverview = {
  partners: [first, second],
  investments: [invested, { ...invested, id: 'b', description: 'Aporte teste', amount: 5000, partnerId: second.id, partnerName: second.name }, { ...invested, id: 'c', description: 'Cancelado teste', amount: 999, status: 'Canceled' }],
  reimbursements: [owed, { ...owed, id: 'd', description: 'Suco teste', amount: 50, paidAmount: 50, remainingAmount: 0, status: 'Paid' }],
}
const detail: ExpenseDetail = { expense: owed, payments: [], notes: '', documentReference: '' }
const response = (value: unknown) => new Response(JSON.stringify(value), { status: 200 })
const clients: QueryClient[] = []
function mount(path = '/financeiro/investimentos') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } }); clients.push(client)
  return render(<QueryClientProvider client={client}><MemoryRouter initialEntries={[path]}><InvestmentsPage /></MemoryRouter></QueryClientProvider>)
}
const mockRequests = (expenses: ExpenseRow[] = []) => vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
  const url = String(input)
  if (url.includes('/attachments')) return response([])
  if (url.includes('/expenses?')) return response({ items: expenses, page: 1, pageSize: 100, total: expenses.length })
  if (url.includes('/partner-investments')) return response(init?.method && init.method !== 'GET' ? invested : overview)
  return response(detail)
})
const sent = (fetch: ReturnType<typeof mockRequests>, method: string) => fetch.mock.calls.filter(([, init]) => init?.method === method).map(([url, init]) => ({ url: String(url), body: JSON.parse(String(init!.body)) }))
afterEach(() => { clients.splice(0).forEach(client => client.clear()); actor.canManageStaff = true; vi.restoreAllMocks() })

it('separa o investido do que a arena deve, sem contar cancelados', () => {
  expect(partnerTotals(overview)).toEqual([
    { name: 'Sócio A', invested: 1000, returned: 50, pending: 600 },
    { name: 'Sócio B', invested: 5000, returned: 0, pending: 0 },
  ])
})

it('mostra totais por sócio e só oferece devolução do que é a devolver', async () => {
  mockRequests(); mount()
  const summary = await screen.findByRole('region', { name: 'Total por sócio' })
  expect(summary).toHaveTextContent('Total investido pelos sóciosR$ 6.000,00A arena tem a devolverR$ 600,00')
  expect(within(summary).getByRole('link', { name: /Sócio A/ })).toHaveTextContent('R$ 1.000,0016,7% do total investidoR$ 600,00 a devolver · R$ 50,00 já devolvido')
  expect(within(summary).getByRole('link', { name: /Sócio B/ })).toHaveTextContent('R$ 5.000,0083,3% do total investidoNada a devolver')
  const table = screen.getByRole('table', { name: 'Investimentos dos sócios' })
  expect(within(table).getAllByRole('button', { name: /^Marcar devolvido/ })).toHaveLength(1)
  expect(within(table).getByRole('button', { name: 'Marcar devolvido Carnes teste' })).toBeVisible()
})

it.each([['investment', '/partner-investments/', { investedDate: day, amount: 150 }], ['refund', '/expenses/', { paidBy: 'Partner', expenseDate: day, amount: 150 }]])('registra %s no destino certo', async (kind, path, body) => {
  const fetch = mockRequests(); const user = userEvent.setup(); mount()
  await user.click(await screen.findByRole('button', { name: 'Novo lançamento' }))
  await user.selectOptions(await screen.findByLabelText('Tipo'), kind)
  await user.type(screen.getByLabelText('Descrição'), 'Raquetes teste')
  await user.type(screen.getByLabelText('Valor (R$)'), '150')
  await user.selectOptions(screen.getByLabelText('Quem pagou'), second.id)
  await user.click(screen.getByRole('button', { name: 'Salvar lançamento' }))
  await waitFor(() => expect(sent(fetch, 'PUT')).toHaveLength(1))
  expect(sent(fetch, 'PUT')[0].url).toContain(path); expect(sent(fetch, 'PUT')[0].body).toMatchObject({ description: 'Raquetes teste', partnerId: second.id, ...body })
})

it('passa um valor a devolver para investimento', async () => {
  const fetch = mockRequests(); const user = userEvent.setup(); mount(`/financeiro/investimentos?acao=ver&registro=${owed.id}`)
  await user.click(await screen.findByText('Este valor é investimento?'))
  await user.click(screen.getByRole('button', { name: 'Passar para investimento' }))
  await waitFor(() => expect(sent(fetch, 'POST')[0]).toMatchObject({ body: { version: 1 } }))
  expect(sent(fetch, 'POST')[0].url).toContain(`/from-expense/${owed.id}`)
})

const csv = `id;data;tipo;descricao;valor;categoria;observacao
aaaaaaaa-0000-4000-8000-000000000001;2026-11-20;Investimento;"Tapete; grande";54,79;Outros;
aaaaaaaa-0000-4000-8000-000000000002;2026-11-20;Investimento;Tapete igual;54,79;Outros;
aaaaaaaa-0000-4000-8000-000000000003;2026-11-21;A devolver;Carnes;1.200,50;Alimentação;Churrasco
aaaaaaaa-0000-4000-8000-000000000004;2026-11-10;A devolver;Talvez repetida;600,00;Alimentação;`

it('lê o arquivo e recusa linhas inválidas ou chaves repetidas', () => {
  expect(parseImport(csv, day).map(row => [row.kind, row.description, row.amount])).toEqual([['investment', 'Tapete; grande', 54.79], ['investment', 'Tapete igual', 54.79], ['refund', 'Carnes', 1200.5], ['refund', 'Talvez repetida', 600]])
  expect(() => parseImport(csv.replace('0002', '0001'), day)).toThrow('Linha 3')
  expect(() => parseImport(csv.replace('1.200,50', '0'), day)).toThrow('Linha 4')
  expect(() => parseImport('a;b\n1;2', day)).toThrow('colunas')
})

it('importa só depois da conferência e desmarca o que pode já existir', async () => {
  const fetch = mockRequests([owed]); const user = userEvent.setup(); mount('/financeiro/investimentos?acao=importar')
  await user.upload(await screen.findByLabelText('Arquivo CSV'), new File([csv], 'arena.csv', { type: 'text/csv' }))
  expect(await screen.findByRole('checkbox', { name: /Talvez repetida/ })).not.toBeChecked()
  expect(sent(fetch, 'PUT')).toHaveLength(0)
  await user.selectOptions(screen.getByLabelText('Sócio que pagou'), first.id)
  await user.click(screen.getByRole('button', { name: 'Importar 3 lançamentos' }))
  expect(await screen.findByText('3 lançamentos importados.')).toBeVisible()
  expect(sent(fetch, 'PUT').map(call => call.url.includes('/partner-investments/'))).toEqual([true, true, false])
})

it('fecha a página para gestor que não é dono, mesmo com acesso ao financeiro', () => {
  actor.canManageStaff = false; const fetch = mockRequests(); mount()
  expect(screen.getByText('Acesso restrito')).toBeInTheDocument(); expect(fetch).not.toHaveBeenCalled()
})
