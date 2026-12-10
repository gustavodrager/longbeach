import { render, screen, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { PortalPayments } from './ClientPayments'
import type { PortalCharge } from './payments'

vi.mock('../auth/authContext', () => ({ useAuth: () => ({ user: { id: 'charges-test', roles: ['Student'], permissions: [] } }) }))
const charge = (value: Partial<PortalCharge> & Pick<PortalCharge, 'id' | 'description'>): PortalCharge =>
  ({ source: 'Matrícula', competence: '2026-10', dueDate: '2026-10-10', amount: 200, status: 'Pendente', paidDate: '', overdue: false, ...value })
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
const clients: QueryClient[] = []
function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } }); clients.push(client)
  render(<QueryClientProvider client={client}><MemoryRouter><PortalPayments /></MemoryRouter></QueryClientProvider>)
}
afterEach(() => { clients.splice(0).forEach(client => client.clear()); vi.restoreAllMocks() })

it('separa o que está em aberto do histórico e orienta o pagamento, sem pagar online', async () => {
  const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation(async input => String(input).endsWith('/charges') ? json([
    charge({ id: 'a', description: 'Mensalidade atrasada', dueDate: '2026-10-01', overdue: true }),
    charge({ id: 'b', description: 'Aula marcada', source: 'Aula avulsa', competence: null, amount: 80.5 }),
    charge({ id: 'c', description: 'Mês anterior', status: 'Pago', paidDate: '2026-09-08' }),
    charge({ id: 'd', description: 'Reserva desfeita', status: 'Cancelado' }),
  ]) : json({ courts: [], teachers: [] }))
  mount()
  const open = await screen.findByRole('list', { name: 'Cobranças em aberto' })
  expect(within(open).getAllByRole('listitem')).toHaveLength(2)
  expect(within(open).getByText('Venceu em 01/10/2026')).toBeInTheDocument()
  expect(within(open).getByText('Matrícula · outubro de 2026')).toBeInTheDocument()
  expect(screen.getByText(/Em aberto:/)).toHaveTextContent('R$ 280,50')
  const history = screen.getByRole('list', { name: 'Histórico de cobranças' })
  expect(within(history).getByText('Pago em 08/09/2026')).toBeInTheDocument()
  expect(within(history).getByText('Cancelado')).toBeInTheDocument()
  expect(screen.getByText(/procure a recepção da Long Beach/)).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /pagar/i })).not.toBeInTheDocument()
  expect(fetch.mock.calls.some(([url]) => String(url).includes('/billing'))).toBe(false)
})

it('explica quando não há cobrança em aberto', async () => {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async input => String(input).endsWith('/charges') ? json([]) : json({ courts: [], teachers: [] }))
  mount()
  expect(await screen.findByText(/Nenhuma cobrança em aberto no seu cadastro/)).toBeInTheDocument()
  expect(screen.queryByRole('heading', { name: 'Histórico' })).not.toBeInTheDocument()
})

it('falha de consulta não aparece como conta zerada', async () => {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async input => String(input).endsWith('/charges') ? json({ message: 'Falha temporária' }, 503) : json({ courts: [], teachers: [] }))
  mount()
  expect(await screen.findByRole('alert')).toBeInTheDocument()
  expect(screen.queryByText(/Nenhuma cobrança em aberto/)).not.toBeInTheDocument()
})
