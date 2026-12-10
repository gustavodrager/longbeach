import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { DeskReceivablesPage } from './DeskReceivablesPage'
import { today } from '../../pages/arenaUi'
import { money } from '../attendance/api'
import type { OpenReceivable, OpenReceivablesPage } from './openReceivables'

const day = today()
const late: OpenReceivable = { id: '11111111-1111-1111-1111-111111111111', version: 3, description: 'Reserva de sábado', origin: 'Arena', customerName: 'Ana Souza', customerRegistered: true, amount: 120, dueDate: '2026-01-10', daysLate: 5 }
const anonymous: OpenReceivable = { id: '22222222-2222-2222-2222-222222222222', version: 1, description: 'Mensalidade sem origem', origin: 'Arena', customerName: '', customerRegistered: false, amount: 80, dueDate: '2099-01-01', daysLate: 0 }
const page = (items: OpenReceivable[], total = items.length): OpenReceivablesPage => ({ items, total, page: 1, pageSize: 20 })
const receiveLate = { name: `Receber ${money(120)} de Ana Souza` }
const clients: QueryClient[] = []
const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status, headers: { 'Content-Type': 'application/json' } })
type FetchSpy = { mock: { calls: [unknown, RequestInit?][] } }
const posts = (fetch: FetchSpy) => fetch.mock.calls.filter(([, init]) => init?.method === 'POST').map(([url, init]) => ({ url: String(url), body: JSON.parse(String(init!.body)) }))
const lists = (fetch: FetchSpy) => fetch.mock.calls.filter(([, init]) => init?.method !== 'POST').map(([url]) => String(url))

function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } }); clients.push(client)
  render(<QueryClientProvider client={client}><MemoryRouter><DeskReceivablesPage /></MemoryRouter></QueryClientProvider>)
}
afterEach(() => { clients.splice(0).forEach(client => client.clear()); vi.restoreAllMocks() })

it('lista o que está em aberto, com atraso e sem cliente identificado, e não oferece histórico nem estorno', async () => {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async () => json(page([late, anonymous])))
  mount()
  expect(await screen.findByText('Ana Souza')).toBeInTheDocument()
  expect(screen.getByText('Reserva de sábado')).toBeInTheDocument()
  expect(screen.getByText(/5 dias em atraso/)).toBeInTheDocument()
  expect(screen.getByText('Sem cliente identificado')).toBeInTheDocument()
  expect(screen.getByText(/Vence em/)).toBeInTheDocument()
  expect(screen.queryByText(/estorn/i)).not.toBeInTheDocument()
  expect(screen.queryByRole('region', { name: 'Recebimento' })).not.toBeInTheDocument()
})

it('busca por cliente ou descrição no servidor', async () => {
  const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => json(page([late])))
  const user = userEvent.setup(); mount()
  await screen.findByText('Ana Souza')
  await user.type(screen.getByLabelText('Buscar por cliente ou descrição'), 'ana')
  await user.click(screen.getByRole('button', { name: 'Buscar' }))
  await waitFor(() => expect(lists(fetch).some(url => url.includes('search=ana') && url.includes('page=1'))).toBe(true))
})

it('registra o recebimento integral com a versão da lista e atualiza a tela', async () => {
  let open = true
  const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation(async (_input, init) => {
    if (init?.method === 'POST') { open = false; return json({ entryId: late.id, version: 4, status: 'Pago', amount: 120, paidDate: day, items: [] }) }
    return json(page(open ? [late] : []))
  })
  const user = userEvent.setup(); mount()
  await user.click(await screen.findByRole('button', receiveLate))
  expect(await screen.findByText(/O recebimento é sempre integral/)).toHaveTextContent('R$ 120,00')
  await user.selectOptions(screen.getByLabelText('Forma de recebimento'), 'Pix')
  await user.click(screen.getByRole('button', { name: 'Registrar recebimento' }))
  expect(await screen.findByText(/Recebimento de R\$ 120,00 registrado para Ana Souza/)).toBeInTheDocument()
  const [sent] = posts(fetch)
  expect(sent.url).toContain(`/api/v1/receivables/${late.id}/receipts`)
  expect(sent.body).toMatchObject({ amount: 120, receivedDate: day, version: 3, method: 'Pix' })
  expect(sent.body.operationId).toMatch(/^[0-9a-f-]{36}$/)
  expect(await screen.findByText('Nada a receber')).toBeInTheDocument()
})

it('recusa data futura sem chamar a API', async () => {
  const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => json(page([late])))
  const user = userEvent.setup(); mount()
  await user.click(await screen.findByRole('button', receiveLate))
  const field = screen.getByLabelText('Data do recebimento')
  expect(field).toHaveAttribute('max', day)
  await user.clear(field); await user.type(field, '2999-01-01')
  await user.click(screen.getByRole('button', { name: 'Registrar recebimento' }))
  expect(field).toBeInvalid()
  expect(posts(fetch)).toHaveLength(0)
})

it('reenvia a mesma chave quando a resposta se perde, sem duplicar', async () => {
  let attempts = 0
  const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation(async (_input, init) => {
    if (init?.method !== 'POST') return json(page([late]))
    attempts += 1
    if (attempts === 1) throw new TypeError('Failed to fetch')
    return json({ entryId: late.id, version: 4, status: 'Pago', amount: 120, paidDate: day, items: [] })
  })
  const user = userEvent.setup(); mount()
  await user.click(await screen.findByRole('button', receiveLate))
  await user.click(screen.getByRole('button', { name: 'Registrar recebimento' }))
  expect(await screen.findByText(/Não foi possível confirmar o recebimento/)).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Registrar recebimento' }))
  await waitFor(() => expect(posts(fetch)).toHaveLength(2))
  const [first, second] = posts(fetch)
  expect(second.body.operationId).toBe(first.body.operationId)
})

it('mostra o conflito de versão e permite atualizar a lista', async () => {
  const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation(async (_input, init) =>
    init?.method === 'POST' ? json({ message: 'O lançamento já foi recebido ou cancelado. Atualize os dados.' }, 409) : json(page([late])))
  const user = userEvent.setup(); mount()
  await user.click(await screen.findByRole('button', receiveLate))
  await user.click(screen.getByRole('button', { name: 'Registrar recebimento' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('já foi recebido')
  expect(screen.getByRole('button', { name: 'Registrar recebimento' })).toBeDisabled()
  const before = lists(fetch).length
  await user.click(screen.getByRole('button', { name: 'Atualizar lista' }))
  await waitFor(() => expect(lists(fetch).length).toBeGreaterThan(before))
  expect(screen.queryByRole('form', { name: 'Registrar recebimento' })).not.toBeInTheDocument()
})

it('pagina quando há mais lançamentos que o limite da página', async () => {
  const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => json(page([late], 45)))
  const user = userEvent.setup(); mount()
  expect(await screen.findByText('Página 1 de 3')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Anterior' })).toBeDisabled()
  await user.click(screen.getByRole('button', { name: 'Próxima' }))
  await waitFor(() => expect(lists(fetch).some(url => url.includes('page=2'))).toBe(true))
})
