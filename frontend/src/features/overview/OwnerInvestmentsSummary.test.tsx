import { render, screen, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { AuthContext, type AuthContextValue } from '../auth/authContext'
import type { AuthUser } from '../auth/types'
import { OwnerInvestmentsSummary } from './OwnerInvestmentsSummary'

const owner: AuthUser = { id: 'owner-investments-test', name: 'Dono de teste', email: 'owner@example.test', roles: ['Manager'], permissions: [], canManageStaff: true }
const data = { partners: [], investments: [{ id: 'a', partnerId: 'p1', partnerName: 'Sócio A', amount: 1000, status: 'Active' }, { id: 'b', partnerId: 'p2', partnerName: 'Sócio B', amount: 5000, status: 'Active' }], reimbursements: [{ id: 'c', partnerId: 'p1', partnerName: 'Sócio A', status: 'Pending', paidAmount: 0, remainingAmount: 600 }] }
function mount(user = owner, status = 200) {
  const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(JSON.stringify(status === 200 ? data : {}), { status }))
  render(<QueryClientProvider client={new QueryClient()}><AuthContext.Provider value={{ user, isBootstrapping: false } as unknown as AuthContextValue}><MemoryRouter><OwnerInvestmentsSummary /></MemoryRouter></AuthContext.Provider></QueryClientProvider>)
  return fetch
}
afterEach(() => vi.restoreAllMocks())

it('mostra o total, a participação de cada sócio e o que a arena deve', async () => {
  mount(); const section = screen.getByRole('region', { name: 'Investimentos dos sócios' })
  expect(await within(section).findByRole('link', { name: /Sócio A/ })).toHaveTextContent('R$ 1.000,0016,7% do total investidoR$ 600,00 a devolver')
  expect(within(section).getByRole('link', { name: /Sócio B/ })).toHaveTextContent('R$ 5.000,0083,3% do total investidoNada a devolver')
  expect(within(section).getAllByRole('link', { name: /Sócio [AB]/ }).map(link => link.textContent?.slice(0, 7))).toEqual(['Sócio B', 'Sócio A'])
  expect(section).toHaveTextContent('Total investido pelos sóciosR$ 6.000,00')
  expect(within(section).getByRole('link', { name: /tem a devolver/ })).toHaveTextContent('R$ 600,00')
})
it('avisa a falha sem mostrar zero', async () => {
  mount(owner, 500); expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível carregar'); expect(screen.queryByText(/R\$/)).not.toBeInTheDocument()
})
it('não consulta nem aparece para quem não é dono', () => {
  const fetch = mount({ ...owner, canManageStaff: false }); expect(screen.queryByRole('region')).not.toBeInTheDocument(); expect(fetch).not.toHaveBeenCalled()
})
