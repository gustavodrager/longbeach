import { render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { TeamSummaryPage } from './TeamSummaryPage'

vi.mock('../auth/authContext', () => ({ useAuth: () => ({ user: { id: 'bar-test', roles: ['Operations'], permissions: ['bar:sales:read'] } }) }))
afterEach(() => vi.restoreAllMocks())

it('mostra quantidades do turno e o que repor, sem valores em dinheiro', async () => {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async input => new Response(JSON.stringify(String(input).endsWith('/checklist')
    ? { date: '2026-12-14', items: [{ id: 'a', title: 'Varrer', checked: true }, { id: 'b', title: 'Contar', checked: false }] }
    : { openTabs: 17, openedToday: 3, itemsToAccept: 1, itemsToDeliver: 2, lowStock: 1, stock: [{ productId: 'p', name: 'Água teste', detail: '0 disponíveis · Bar' }], shoppingOpen: 2, shoppingUrgent: 1, cashOpen: true })))
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter><TeamSummaryPage /></MemoryRouter></QueryClientProvider>)
  expect(await screen.findByRole('link', { name: /Comandas abertas\s*17\s*3 abertas hoje/ })).toHaveAttribute('href', '/atendimento/comandas')
  expect(screen.getByRole('link', { name: /Para entregar\s*2\s*1 esperando aceite/ })).toHaveAttribute('href', '/atendimento/pedidos')
  expect(await screen.findByRole('link', { name: /Checklist de hoje\s*1 de 2\s*Faltam 1/ })).toHaveAttribute('href', '/bar/checklist')
  expect(screen.getByRole('link', { name: /Lista de compras\s*2\s*1 urgente/ })).toBeInTheDocument()
  expect(screen.getByRole('link', { name: /Caixa\s*Aberto/ })).toBeInTheDocument()
  expect(screen.getByText('Água teste')).toBeInTheDocument()
  expect(document.body.textContent).not.toContain('R$')
})
