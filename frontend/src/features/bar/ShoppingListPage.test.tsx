import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { AuthContext, type AuthContextValue } from '../auth/authContext'
import { staffPathAllowed } from '../auth/access'
import { ShoppingListPage } from './ShoppingListPage'
import { barNavigation } from '../../components/navigation'
import type { AuthUser } from '../auth/types'

const user: AuthUser = { id: 'monica', name: 'Atendente Teste', email: 'test@example.invalid', roles: ['Operations'], permissions: ['bar:sales:read'] }
const auth: AuthContextValue = { user, isBootstrapping: false, signIn: async () => {}, signInWithGoogle: async () => {}, signOut: async () => {}, changePassword: async () => {}, completeFirstAccessWithGoogle: async () => {} }
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } })
type Row = { id: string; kind: string; description: string; details: string | null; urgent: boolean; state: string; createdBy: string; createdAtUtc: string; resolvedBy?: string; resolvedAtUtc?: string }
const clients: QueryClient[] = []
afterEach(() => { cleanup(); clients.splice(0).forEach(client => client.clear()); vi.restoreAllMocks() })

function server(failFirstAdd = false) {
  const rows: Row[] = []; const posts: { path: string; body: Record<string, unknown> }[] = []
  let fail = failFirstAdd
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const path = String(input)
    if (init?.method === 'POST') {
      const body = JSON.parse(String(init.body)); posts.push({ path, body })
      if (path.endsWith('/shopping-list')) {
        if (!rows.some(row => row.id === body.id)) rows.push({ ...body, state: 'Open', createdBy: user.name, createdAtUtc: '2026-12-05T12:00:00Z' })
        if (fail) { fail = false; return json({ detail: 'Resposta perdida' }, 503) }
      } else {
        const [id, action] = path.split('/').slice(-2)
        Object.assign(rows.find(row => row.id === id)!, { state: action === 'done' ? 'Done' : action === 'remove' ? 'Removed' : 'Open', resolvedBy: user.name, resolvedAtUtc: '2026-12-05T13:00:00Z' })
      }
    }
    return json({ open: rows.filter(row => row.state === 'Open'), done: rows.filter(row => row.state === 'Done') })
  })
  return { rows, posts }
}
function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } }); clients.push(client)
  render(<QueryClientProvider client={client}><AuthContext.Provider value={auth}><ShoppingListPage /></AuthContext.Provider></QueryClientProvider>)
}

it('anota um serviço urgente, repete o mesmo registro após resposta perdida, conclui e reabre', async () => {
  const api = server(true); mount()
  await screen.findByText('Nada pendente.')
  fireEvent.click(screen.getByRole('button', { name: 'Serviço' }))
  fireEvent.change(screen.getByLabelText('O que precisa?'), { target: { value: 'Consertar freezer' } })
  fireEvent.click(screen.getByLabelText('Urgente'))
  fireEvent.click(screen.getByRole('button', { name: 'Adicionar à lista' }))
  await screen.findByText('Resposta perdida')
  expect(screen.getByLabelText('O que precisa?')).toHaveValue('Consertar freezer')
  fireEvent.click(screen.getByRole('button', { name: 'Adicionar à lista' }))
  await screen.findByText('Adicionado à lista.')
  expect(api.rows).toHaveLength(1); expect(api.posts[1].body).toEqual(api.posts[0].body)
  expect(api.posts[0].body).toMatchObject({ kind: 'Service', description: 'Consertar freezer', urgent: true, details: null })
  expect(screen.getByLabelText('O que precisa?')).toHaveValue('')
  const row = screen.getByRole('article', { name: 'Consertar freezer' })
  expect(within(row).getByText('Urgente')).toBeInTheDocument()
  fireEvent.click(within(row).getByRole('button', { name: 'Feito' }))
  await screen.findByText('Marcado como concluído.')
  expect(screen.getByText('Concluídos recentes (1)')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Reabrir' }))
  await screen.findByText('Voltou para os pendentes.')
  expect(screen.getByText('Pendentes (1)')).toBeInTheDocument()
})

it('só remove depois da confirmação', async () => {
  const api = server(); mount()
  fireEvent.change(await screen.findByLabelText('O que precisa?'), { target: { value: 'Gelo' } })
  fireEvent.click(screen.getByRole('button', { name: 'Adicionar à lista' }))
  const remove = await screen.findByRole('button', { name: 'Remover' })
  await waitFor(() => expect(remove).toBeEnabled())
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
  fireEvent.click(remove); expect(api.posts).toHaveLength(1)
  confirm.mockReturnValue(true); fireEvent.click(remove)
  await screen.findByText('Removido da lista.'); expect(api.rows[0].state).toBe('Removed')
})

it('fica disponível para quem tem qualquer menu do bar, sem abrir o registro de compras', () => {
  const scoped = (menus: string[]): AuthUser => ({ ...user, staffAccess: { typeId: 'bar', name: 'Bar', role: 'Operations', menus, actions: [], homePath: '/conta' } })
  expect(staffPathAllowed(scoped(['bar.tabs']), '/bar/lista-de-compras')).toBe(true)
  expect(staffPathAllowed(scoped(['customers']), '/bar/lista-de-compras')).toBe(false)
  expect(staffPathAllowed(scoped(['bar.tabs']), '/bar/compras')).toBe(false)
  expect(barNavigation.find(item => item.href === '/bar/lista-de-compras')?.permission).toBe('bar:sales:read')
})
