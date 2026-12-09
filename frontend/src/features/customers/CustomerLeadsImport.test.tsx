import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { UnsavedChangesProvider } from '../../components/managementUi'
import { AuthContext, type AuthContextValue } from '../auth/authContext'
import type { AuthUser } from '../auth/types'
import { CustomerLeadsImport } from './CustomerLeadsImport'
import type { LeadResult } from './api'

const manager: AuthUser = { id: 'leads-test', name: 'Gestão', email: 'g@example.invalid', roles: ['Manager'], permissions: ['customers:read', 'customers:write'] }
const result = (preview: boolean): LeadResult => ({ preview, new: 1, samePhone: 1, alreadyImported: 0, rows: [
  { reference: 'AD7-001', name: 'Pessoa Um', state: 'New', customerName: null },
  { reference: 'AD7-002', name: 'Pessoa Dois', state: 'SamePhone', customerName: 'Cliente antigo' }] })
const csv = () => new File(['referencia;nome;telefone;email\nAD7-001;Pessoa Um;(13) 97407-9621;\nAD7-002;Pessoa Dois;13991196449;'], 'leads.csv', { type: 'text/csv' })
function mount(user: AuthUser = manager) {
  const router = createMemoryRouter([{ path: '*', element: <UnsavedChangesProvider><CustomerLeadsImport /></UnsavedChangesProvider> }])
  render(<QueryClientProvider client={new QueryClient()}><AuthContext.Provider value={{ user, isBootstrapping: false } as unknown as AuthContextValue}><RouterProvider router={router} /></AuthContext.Provider></QueryClientProvider>)
}
const posts = (fetch: { mock: { calls: unknown[][] } }) => fetch.mock.calls.map(([, init]) => (init as RequestInit | undefined)?.body ? JSON.parse(String((init as RequestInit).body)) : null).filter(Boolean)
afterEach(() => vi.restoreAllMocks())

it('confere antes de gravar, mostra quem já é cliente e importa só depois da confirmação', async () => {
  const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => new Response(JSON.stringify(result(JSON.parse(String(init!.body)).preview)), { status: 200 }))
  const confirm = vi.spyOn(window, 'confirm'); const user = userEvent.setup(); mount()
  await user.click(screen.getByRole('button', { name: 'Importar contatos pendentes' }))
  const panel = within(screen.getByRole('dialog'))
  await user.type(panel.getByLabelText('Origem dos contatos'), 'Portal AD7')
  await user.upload(panel.getByLabelText(/Arquivo CSV/), csv())
  const list = await panel.findByRole('list', { name: 'Contatos do arquivo' })
  expect(list).toHaveTextContent('Pessoa Um AD7-001 · Novo contato'); expect(list).toHaveTextContent('Pessoa Dois AD7-002 · Já é cliente (Cliente antigo)')
  expect(posts(fetch)).toHaveLength(1); expect(posts(fetch)[0]).toMatchObject({ preview: true, origin: 'Portal AD7', rows: [{ reference: 'AD7-001', name: 'Pessoa Um', phone: '(13) 97407-9621' }, { reference: 'AD7-002' }] })
  await user.click(panel.getByRole('button', { name: 'Importar 1 contatos como pendentes' }))
  expect(await screen.findByText(/1 contato importado como pendentes\. 1 já eram clientes\./)).toBeVisible()
  expect(posts(fetch)).toHaveLength(2); expect(posts(fetch)[1]).toMatchObject({ preview: false, operationId: posts(fetch)[0].operationId })
  expect(confirm).not.toHaveBeenCalled()
})

it('avisa arquivo inválido sem chamar a API e exige a origem', async () => {
  const fetch = vi.spyOn(globalThis, 'fetch'); const user = userEvent.setup(); mount()
  await user.click(screen.getByRole('button', { name: 'Importar contatos pendentes' }))
  const panel = within(screen.getByRole('dialog'))
  await user.upload(panel.getByLabelText(/Arquivo CSV/), new File(['nome;telefone\nA;1'], 'x.csv', { type: 'text/csv' }))
  expect(await panel.findByRole('alert')).toHaveTextContent('colunas')
  await user.upload(panel.getByLabelText(/Arquivo CSV/), csv())
  expect(await panel.findByRole('button', { name: 'Conferir 2 contatos' })).toBeDisabled()
  expect(fetch).not.toHaveBeenCalled()
})

it('só aparece para a gestão', () => {
  mount({ ...manager, roles: ['Operations'], permissions: ['customers:read', 'customers:write'] }); expect(screen.queryByRole('button', { name: 'Importar contatos pendentes' })).not.toBeInTheDocument()
})
