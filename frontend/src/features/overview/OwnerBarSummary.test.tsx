import { render, screen, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { AuthContext, type AuthContextValue } from '../auth/authContext'
import type { AuthUser } from '../auth/types'
import { OwnerBarSummary } from './OwnerBarSummary'

const owner: AuthUser = { id: 'owner-bar-test', name: 'Dono de teste', email: 'owner@example.test', roles: ['Manager'], permissions: [], canManageStaff: true }
const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status, headers: { 'Content-Type': 'application/json' } })
const rows = { items: [], page: 1, pageSize: 1, total: 0 }
const metric = (value: number, unit = 'count') => ({ metric: 'x', title: 'x', value, unit, current: true, fromUtc: '', toUtc: '', updatedAtUtc: '2026-12-06T15:00:00Z', explanation: '', rows })
const values: Record<string, [number, string]> = {
  'open-tabs': [7, 'count'], 'pending-payments': [123.5, 'money'], cash: [480, 'money'],
  'low-stock-bar': [3, 'count'], received: [1300, 'money'],
}
// Consumption by period (first day / day after the last one).
const consumption: Record<string, number> = {
  '2026-12-07/2026-12-08': 1520.9, '2026-12-01/2026-12-08': 9800, '2026-11-01/2026-12-01': 41250.5,
  '2027-01-01/2027-01-02': 310, '2026-12-01/2027-01-01': 52000,
}
const now = (instant: string) => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(instant)) }
const clients: QueryClient[] = []
function routed(list: unknown = { open: [{ id: 'a', urgent: true }, { id: 'b', urgent: false }], done: [] }, failing: string[] = []) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async input => {
    const url = String(input)
    if (url.includes('/api/v1/bar/shopping-list')) return failing.includes('shopping-list') ? json({}, 500) : json(list)
    if (url.includes('/tabs/reports/consumption?')) {
      // Each period answers with its own figure, so swapped months cannot pass.
      const params = new URL(url, 'http://test').searchParams
      const value = consumption[`${params.get('fromUtc')?.slice(0, 10)}/${params.get('toUtc')?.slice(0, 10)}`]
      return failing.includes('consumption') || value === undefined ? json({}, 500) : json(metric(value, 'money'))
    }
    const key = Object.keys(values).find(name => url.includes(`/tabs/reports/${name}?`))
    if (key) return failing.includes(key) ? json({}, 500) : json(metric(...values[key]))
    return json({ message: 'unexpected' }, 404)
  })
}
function mount(ui = <OwnerBarSummary />, user: AuthUser = owner) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } }); clients.push(client)
  const auth = { user, isBootstrapping: false } as unknown as AuthContextValue
  return render(<QueryClientProvider client={client}><AuthContext.Provider value={auth}><MemoryRouter>{ui}</MemoryRouter></AuthContext.Provider></QueryClientProvider>)
}
beforeEach(() => now('2026-12-07T15:00:00Z'))
afterEach(() => { clients.splice(0).forEach(client => client.clear()); vi.useRealTimers(); vi.restoreAllMocks() })

it('resume o Bar com os indicadores de agora, de hoje e a lista de compras, cada um com seu link', async () => {
  const fetch = routed(); mount()
  const section = await screen.findByRole('region', { name: 'Bar' })
  const tile = async (label: string) => (await within(section).findByText(label)).closest('a')!
  expect(await tile('Comandas abertas')).toHaveTextContent('7')
  expect(await tile('Comandas abertas')).toHaveAttribute('href', '/bar/indicadores/open-tabs')
  expect(within(section).queryByText(/Pedidos aguardando/)).not.toBeInTheDocument()
  expect(fetch.mock.calls.some(call => String(call[0]).includes('/tabs/reports/orders'))).toBe(false)
  expect(await tile('Pix aguardando confirmação')).toHaveTextContent('R$ 123,50')
  expect(await tile('Dinheiro no caixa')).toHaveTextContent('R$ 480,00')
  expect(await tile('Estoque baixo no Bar')).toHaveTextContent('3')
  expect(await tile('Consumo de hoje')).toHaveTextContent('R$ 1.520,90')
  expect(await tile('Recebido hoje no Bar')).toHaveTextContent('R$ 1.300,00')
  expect(await tile('Consumo de hoje')).toHaveAttribute('href', expect.stringMatching(/^\/bar\/indicadores\/consumption\?de=\d{4}-\d{2}-\d{2}&ate=\d{4}-\d{2}-\d{2}$/))
  const shopping = await tile('Lista de compras')
  expect(shopping).toHaveTextContent('2 pendente(s)'); expect(shopping).toHaveTextContent('1 urgente(s)')
  expect(shopping).toHaveAttribute('href', '/bar/lista-de-compras')
  expect(await within(section).findByText(/Atualizado em/)).toBeVisible()
  const periodCalls = fetch.mock.calls.map(call => String(call[0])).filter(url => /consumption|received/.test(url))
  // Today's consumption and receipts, plus consumption of this month and of the previous one.
  expect(periodCalls).toHaveLength(4); periodCalls.forEach(url => expect(url).toMatch(/fromUtc=.+&toUtc=.+&pageSize=1/))
})

it('mostra no cartão de consumo o total do mês vigente e o do mês anterior, cada um com seu link', async () => {
  routed(); mount()
  const month = await screen.findByRole('link', { name: /Dezembro até hoje/ })
  await within(month).findByText('R$ 9.800,00')
  expect(month).toHaveAttribute('href', '/bar/indicadores/consumption?de=2026-12-01&ate=2026-12-07')
  const previous = screen.getByRole('link', { name: /Novembro/ })
  await within(previous).findByText('R$ 41.250,50')
  expect(previous).toHaveAttribute('href', '/bar/indicadores/consumption?de=2026-11-01&ate=2026-11-30')
})

it('em 1º de janeiro compara com dezembro do ano anterior', async () => {
  now('2027-01-01T15:00:00Z')
  routed(); mount()
  const month = await screen.findByRole('link', { name: /Janeiro até hoje/ })
  await within(month).findByText('R$ 310,00')
  const previous = screen.getByRole('link', { name: /Dezembro/ })
  await within(previous).findByText('R$ 52.000,00')
  expect(previous).toHaveAttribute('href', '/bar/indicadores/consumption?de=2026-12-01&ate=2026-12-31')
  expect(screen.getByText('Consumo de hoje').closest('a')).toHaveTextContent('R$ 310,00')
})

it('não mostra zero quando os totais do consumo falham', async () => {
  routed(undefined, ['consumption']); mount()
  for (const name of [/Dezembro até hoje/, /Novembro/]) await within(await screen.findByRole('link', { name })).findByText('Falha ao carregar')
})

it('não mostra zero quando um indicador falha: avisa e deixa tentar de novo', async () => {
  routed(undefined, ['cash'])
  mount()
  expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível atualizar parte do resumo do Bar')
  expect(screen.getByText('Dinheiro no caixa').closest('a')).toHaveTextContent('Falha ao carregar')
  expect(screen.getByText('Dinheiro no caixa').closest('a')).not.toHaveTextContent('R$ 0,00')
  expect(screen.getByRole('button', { name: 'Tentar novamente' })).toBeEnabled()
})

it('não aparece para quem não pode ver o Bar', () => {
  const fetch = routed()
  mount(<OwnerBarSummary />, { ...owner, roles: ['Teacher'], canManageStaff: false })
  expect(screen.queryByRole('region', { name: 'Bar' })).not.toBeInTheDocument()
  expect(fetch).not.toHaveBeenCalled()
})
