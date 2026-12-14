import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { DirectTabSale } from './DirectTabSale'
import type { Tab } from './api'

vi.mock('../auth/authContext', () => ({ useAuth: () => ({ user: { id: 'bar-test', roles: ['Manager'], permissions: ['bar:sales:operate', 'bar:sales:read'] } }) }))
const base: Tab = { id: 'tab-test', number: 7, name: 'Mesa teste', mode: 'Open', state: 'Open', locationId: 'bar', actorId: 'bar-test', total: 0, paid: 0, pending: 0, due: 0, payable: 0, createdAtUtc: '2026-12-14T12:00:00Z', items: [], payments: [], history: [], allowedActions: [] }
afterEach(() => { vi.restoreAllMocks(); localStorage.clear() })

it('adiciona um valor pela tela de venda da comanda e mostra o lançamento', async () => {
  let saved: Tab = base
  const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input)
    if (init?.method === 'POST' && url.endsWith('/charges')) {
      const body = JSON.parse(String(init.body))
      saved = { ...base, version: 2, total: body.amount, due: body.amount, payable: body.amount, history: [{ id: 'charge-1', kind: 'ChargeAdded', amount: body.amount, reason: body.description, createdAtUtc: '2026-12-14T12:05:00Z' }] }
      return new Response(JSON.stringify(saved))
    }
    return new Response(JSON.stringify(url.includes('/tabs/catalog') ? [] : saved))
  })
  const user = userEvent.setup()
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter><DirectTabSale tabId="tab-test" /></MemoryRouter></QueryClientProvider>)
  await user.click(await screen.findByRole('button', { name: 'Adicionar valor' }))
  await user.type(screen.getByLabelText('Valor (R$)'), '10,00')
  await user.type(screen.getByLabelText('Descrição (opcional)'), 'Aluguel de bola')
  await waitFor(() => expect(screen.getByRole('button', { name: 'Adicionar à comanda' })).toBeEnabled())
  await user.click(screen.getByRole('button', { name: 'Adicionar à comanda' }))
  expect(await screen.findByText('Valor adicionado à comanda.')).toBeInTheDocument()
  expect(await screen.findByText('Aluguel de bola')).toBeInTheDocument()
  expect(screen.queryByLabelText('Valor (R$)')).not.toBeInTheDocument()
  const posts = fetch.mock.calls.filter(([, init]) => init?.method === 'POST')
  expect(posts).toHaveLength(1)
  expect(JSON.parse(String(posts[0][1]!.body))).toMatchObject({ amount: 10, description: 'Aluguel de bola' })
})
