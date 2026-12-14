import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { AuthContext, type AuthContextValue } from '../auth/authContext'
import type { AuthUser } from '../auth/types'
import { CustomerLinks } from './CustomerLinks'
import type { Customer } from './api'

const actor: AuthUser = { id: 'operator-fixture', name: 'Operação fictícia', email: 'operator@example.invalid', roles: ['Operations'], permissions: ['customers:read', 'customers:write', 'students:read'] }
const customer: Customer = { id: 'customer-fixture', name: 'Pessoa Teste', phone: '11988887777', email: null, status: 'Ativo', version: 2, origin: 'Manual', incomplete: false, userId: null, profiles: ['Aluno'], mergedIntoId: null }
const clients: QueryClient[] = []; const routers: ReturnType<typeof createMemoryRouter>[] = []
function json(body: unknown, status = 200) { return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }) }
function mount(user = actor, refresh = vi.fn()) {
  const auth: AuthContextValue = { user, isBootstrapping: false, signIn: async () => {}, signInWithGoogle: async () => {}, signOut: async () => {}, changePassword: async () => {}, completeFirstAccessWithGoogle: async () => {} }
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } }); clients.push(client)
  const router = createMemoryRouter([{ path: '*', element: <AuthContext.Provider value={auth}><CustomerLinks customer={customer} /></AuthContext.Provider> }]); routers.push(router)
  render(<QueryClientProvider client={client}><RouterProvider router={router} /></QueryClientProvider>); return { refresh }
}
afterEach(() => { cleanup(); clients.splice(0).forEach(client => client.clear()); routers.splice(0).forEach(router => router.dispose()); vi.restoreAllMocks() })

it('links usam sourceId/parentId reais e ocultam registros sem a permissão de origem', async () => {
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(json([{ kind: 'students', sourceId: 'student-other-id', parentId: null, name: 'Ficha escolar sintética' }, { kind: 'rentalMembers', sourceId: 'member-id', parentId: 'group-other-id', name: 'Grupo privado sintético' }, { kind: 'tabs', sourceId: 'tab-id', parentId: null, name: 'Comanda privada sintética' }]))
  mount(); expect(await screen.findByRole('link', { name: /Ficha escolar sintética/ })).toHaveAttribute('href', '/alunos/student-other-id'); expect(screen.queryByText(/Grupo privado/)).not.toBeInTheDocument(); expect(screen.queryByText(/Comanda privada/)).not.toBeInTheDocument(); expect(screen.queryByLabelText('Buscar conta de acesso')).not.toBeInTheDocument()
})

it('mensalista aponta para grupo pai, preservando identidade distinta do cliente e do integrante', async () => {
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(json([{ kind: 'rentalMembers', sourceId: 'member-id', parentId: 'group-other-id', name: 'Grupo Sintético' }]))
  mount({ ...actor, permissions: ['customers:read', 'projects:read'] }); expect(await screen.findByRole('link', { name: /Grupo Sintético/ })).toHaveAttribute('href', '/mensalistas/group-other-id?secao=integrantes')
})
