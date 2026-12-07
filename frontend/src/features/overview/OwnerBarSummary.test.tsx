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
  'open-tabs': [7, 'count'], orders: [2, 'count'], 'pending-payments': [123.5, 'money'], cash: [480, 'money'],
  'low-stock-bar': [3, 'count'], consumption: [1520.9, 'money'], received: [1300, 'money'],
}
const clients: QueryClient[] = []
function routed(list: unknown = { open: [{ id: 'a', urgent: true }, { id: 'b', urgent: false }], done: [] }, failing: string[] = []) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async input => {
    const url = String(input)
    if (url.includes('/api/v1/bar/shopping-list')) return failing.includes('shopping-list') ? json({}, 500) : json(list)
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
afterEach(() => { clients.splice(0).forEach(client => client.clear()); vi.restoreAllMocks() })

it('resume o Bar com os indicadores de agora, de hoje e a lista de compras, cada um com seu link', async () => {
  const fetch = routed(); mount()
  const section = await screen.findByRole('region', { name: 'Bar' })
  const tile = async (label: string) => (await within(section).findByText(label)).closest('a')!
  expect(await tile('Comandas abertas')).toHaveTextContent('7')
  expect(await tile('Comandas abertas')).toHaveAttribute('href', '/bar/indicadores/open-tabs')
  expect(await tile('Pedidos aguardando a equipe')).toHaveTextContent('2')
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
  expect(periodCalls).toHaveLength(2); periodCalls.forEach(url => expect(url).toMatch(/fromUtc=.+&toUtc=.+&pageSize=1/))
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
