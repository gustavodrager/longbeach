import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { EntryReceiptPanel } from './EntryReceiptPanel'
import { today } from '../../pages/arenaUi'
import type { EntryReceiptHistory, EntryReceiptItem } from './entryReceipts'

vi.mock('../auth/authContext', () => ({ useAuth: () => ({ user: { id: 'receipt-test', roles: ['Manager'], permissions: ['finance:read', 'finance:write'] } }) }))
const day = today()
const entry = { id: '44444444-4444-4444-4444-444444444444', amount: 250, direction: 'Receber' }
const pending: EntryReceiptHistory = { entryId: entry.id, version: 3, status: 'Pendente', amount: 250, paidDate: '', items: [] }
const receiptItem: EntryReceiptItem = { id: '55555555-5555-5555-5555-555555555555', type: 'Receipt', reversesId: null, amount: 250, receivedDate: day, method: 'Pix', notes: 'Conferido', reason: null, actorId: 'a', recordedAtUtc: `${day}T12:00:00Z`, reversed: false }
const paid: EntryReceiptHistory = { ...pending, version: 4, status: 'Pago', paidDate: day, items: [receiptItem] }
const clients: QueryClient[] = []
const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status, headers: { 'Content-Type': 'application/json' } })
function mount(props: Partial<Parameters<typeof EntryReceiptPanel>[0]> = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } }); clients.push(client)
  const onChanged = vi.fn().mockResolvedValue(undefined)
  render(<QueryClientProvider client={client}><MemoryRouter><EntryReceiptPanel entry={entry} canWrite onChanged={onChanged} {...props} /></MemoryRouter></QueryClientProvider>)
  return { onChanged }
}
type FetchSpy = { mock: { calls: [unknown, RequestInit?][] } }
const bodies = (fetch: FetchSpy) => fetch.mock.calls.filter(([, init]) => init?.method === 'POST').map(([, init]) => JSON.parse(String(init!.body)))
afterEach(() => { clients.splice(0).forEach(client => client.clear()); vi.restoreAllMocks() })

it('não aparece em lançamentos a pagar', () => {
  const fetch = vi.spyOn(globalThis, 'fetch'); mount({ entry: { ...entry, direction: 'Pagar' } })
  expect(screen.queryByRole('region', { name: 'Recebimento' })).not.toBeInTheDocument(); expect(fetch).not.toHaveBeenCalled()
})

it('registra o recebimento integral com a versão do servidor e recarrega os dados', async () => {
  const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation(async (_input, init) => init?.method === 'POST' ? json(paid) : json(pending))
  const user = userEvent.setup(); const { onChanged } = mount()
  expect(await screen.findByText(/O recebimento é sempre integral/)).toHaveTextContent('R$ 250,00')
  await user.selectOptions(screen.getByLabelText('Forma de recebimento'), 'Pix')
  await user.type(screen.getByLabelText('Observações (opcional)'), 'Conferido')
  await user.click(screen.getByRole('button', { name: 'Registrar recebimento' }))
  await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1))
  const [body] = bodies(fetch)
  expect(body).toMatchObject({ amount: 250, receivedDate: day, version: 3, method: 'Pix', notes: 'Conferido' })
  expect(body.operationId).toMatch(/^[0-9a-f-]{36}$/)
  expect(await screen.findByRole('button', { name: 'Estornar recebimento' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Registrar recebimento' })).not.toBeInTheDocument()
  expect(within(screen.getByRole('list', { name: 'Histórico de recebimentos' })).getByText(/Recebimento · .* · Pix · R\$ 250,00/)).toBeInTheDocument()
})

it('recusa data futura sem chamar a API', async () => {
  const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => json(pending))
  const user = userEvent.setup(); mount()
  const field = await screen.findByLabelText('Data do recebimento')
  expect(field).toHaveAttribute('max', day)
  await user.clear(field); await user.type(field, '2999-01-01')
  await user.click(screen.getByRole('button', { name: 'Registrar recebimento' }))
  expect(field).toBeInvalid()
  expect(bodies(fetch)).toHaveLength(0)
})

it('reenvia a mesma chave quando a resposta se perde, sem duplicar', async () => {
  let attempts = 0
  const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation(async (_input, init) => {
    if (init?.method !== 'POST') return json(pending)
    attempts += 1
    if (attempts === 1) throw new TypeError('network')
    return json(paid)
  })
  const user = userEvent.setup(); const { onChanged } = mount()
  await user.click(await screen.findByRole('button', { name: 'Registrar recebimento' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível confirmar a operação')
  await user.click(screen.getByRole('button', { name: 'Registrar recebimento' }))
  await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1))
  const [first, second] = bodies(fetch); expect(first.operationId).toBe(second.operationId)
})

it('mostra o conflito de versão e permite atualizar os dados', async () => {
  let history = pending
  const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation(async (_input, init) => {
    if (init?.method === 'POST') return json({ title: 'Confira o recebimento', detail: 'O lançamento mudou. Atualize os dados antes de registrar o recebimento.' }, 409)
    return json(history)
  })
  const user = userEvent.setup(); const { onChanged } = mount()
  await user.click(await screen.findByRole('button', { name: 'Registrar recebimento' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('O lançamento mudou')
  expect(screen.getByRole('button', { name: 'Registrar recebimento' })).toBeDisabled()
  history = { ...pending, version: 4 }
  await user.click(screen.getByRole('button', { name: 'Atualizar dados' }))
  await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1))
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Registrar recebimento' })).toBeEnabled()
  expect(fetch.mock.calls.filter(([, init]) => (init as RequestInit | undefined)?.method !== 'POST').length).toBeGreaterThan(1)
})

it('estorna o recebimento ativo com motivo e volta a aceitar um novo recebimento', async () => {
  const reversed: EntryReceiptHistory = { ...pending, version: 5, items: [{ ...receiptItem, reversed: true }, { ...receiptItem, id: '66666666-6666-6666-6666-666666666666', type: 'Reversal', reversesId: receiptItem.id, notes: null, reason: 'Valor errado', reversed: false }] }
  const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation(async (_input, init) => init?.method === 'POST' ? json(reversed) : json(paid))
  const user = userEvent.setup(); const { onChanged } = mount()
  await user.click(await screen.findByRole('button', { name: 'Estornar recebimento' }))
  expect(screen.getByLabelText('Motivo do estorno')).toBeInvalid()
  expect(bodies(fetch)).toHaveLength(0)
  await user.type(screen.getByLabelText('Motivo do estorno'), '   ')
  await user.click(screen.getByRole('button', { name: 'Estornar recebimento' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Informe o motivo do estorno.')
  expect(bodies(fetch)).toHaveLength(0)
  await user.clear(screen.getByLabelText('Motivo do estorno'))
  await user.type(screen.getByLabelText('Motivo do estorno'), 'Valor errado')
  await user.click(screen.getByRole('button', { name: 'Estornar recebimento' }))
  await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1))
  const [body] = bodies(fetch); expect(body).toMatchObject({ version: 4, reason: 'Valor errado' })
  expect(String(fetch.mock.calls.find(([, init]) => (init as RequestInit | undefined)?.method === 'POST')![0])).toContain(`/receipts/${receiptItem.id}/reversal`)
  expect(await screen.findByRole('button', { name: 'Registrar recebimento' })).toBeInTheDocument()
  expect(screen.getByText(/estornado/)).toBeInTheDocument()
})

it('sem permissão de escrita só mostra o histórico', async () => {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async () => json(paid))
  mount({ canWrite: false })
  expect(await screen.findByRole('list', { name: 'Histórico de recebimentos' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Estornar recebimento' })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Registrar recebimento' })).not.toBeInTheDocument()
})

it('permite tentar de novo quando o histórico não carrega', async () => {
  let calls = 0
  vi.spyOn(globalThis, 'fetch').mockImplementation(async () => { calls += 1; return calls === 1 ? json({ detail: 'erro' }, 500) : json(pending) })
  const user = userEvent.setup(); mount()
  await user.click(await screen.findByRole('button', { name: 'Tentar novamente' }))
  expect(await screen.findByRole('button', { name: 'Registrar recebimento' })).toBeInTheDocument()
})
