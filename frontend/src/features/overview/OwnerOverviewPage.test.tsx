import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { AuthContext, type AuthContextValue } from '../auth/authContext'
import type { AuthUser } from '../auth/types'
import { DashboardPage } from '../../pages/DashboardPage'
import { OwnerOverviewPage } from './OwnerOverviewPage'
import type { GoalEstimate, OwnerOverview } from './ownerOverviewApi'

// The Bar block has its own requests and tests (OwnerBarSummary.test.tsx); here only the owners' report is under test.
vi.mock('./OwnerBarSummary', () => ({ OwnerBarSummary: () => <section aria-label="Resumo do Bar (teste)" /> }))
vi.mock('./OwnerInvestmentsSummary', () => ({ OwnerInvestmentsSummary: () => <h2>Investimentos dos sócios</h2> }))

const owner: AuthUser = { id: 'owner-overview-test', name: 'Dono de teste', email: 'owner@example.test', roles: ['Manager'], permissions: [], canManageStaff: true }
const price = (amount: number, multiplier: number): GoalEstimate => ({ estimatedMonthlyCents: amount * multiplier, averageMonthlyCents: amount, sampleCount: 2, priceReference: 'segment', usesFallback: true })
function report(): OwnerOverview {
  return {
    month: '2026-11', asOfDate: '2026-11-20', queriedAtUtc: '2026-11-20T15:00:00Z', timeZone: 'America/Sao_Paulo',
    school: { activeStudents: 2, activeEnrollments: 3, activeClasses: 2, knownMonthlyCents: 45000, priceSampleCount: 2, missingPriceCount: 1 },
    rentals: { activeGroups: 2, knownMonthlyCents: 110000, priceSampleCount: 1, missingPriceCount: 1 },
    recurring: { knownMonthlyCents: 155000, missingPriceCount: 2, schoolTargetMonthlyCents: 3375000, rentalTargetMonthlyCents: 1540000, targetMonthlyCents: 4915000, barTargetMonthlyCents: null },
    targets: { classesPerWeekday: 5, placesPerClass: 6, rentalGroupsPerWeekday: 2, weeklyClasses: 25, weeklyPlaces: 150, weeklyRentalGroups: 14 },
    weekdays: Array.from({ length: 7 }, (_, weekDay) => ({ weekDay, classes: [1, 2].includes(weekDay) ? 1 : 0, enrollmentPlaces: weekDay === 1 ? 2 : weekDay === 2 ? 1 : 0, rentalGroups: [1, 2].includes(weekDay) ? 1 : 0, schoolGoal: price(22500, weekDay >= 1 && weekDay <= 5 ? 30 : 0), rentalGoal: price(110000, 2) })),
    finance: {
      school: { billedCents: 20000, receivedCents: 15000, outstandingCents: 5000, overdueCents: 4000, chargeCount: 2, partiallyPaidCount: 1, manualPaidCount: 0, overdueChargeCount: 1, basis: 'competence' },
      rentals: { billedCents: 40000, receivedCents: 10000, outstandingCents: 30000, overdueCents: 0, chargeCount: 1, partiallyPaidCount: 1, manualPaidCount: 1, overdueChargeCount: 0, basis: 'competence' },
      otherSchool: { billedCents: 7000, receivedCents: 5000, outstandingCents: 2000, overdueCents: 500, chargeCount: 2, partiallyPaidCount: 1, manualPaidCount: 0, overdueChargeCount: 1, basis: 'due-date' },
      bar: { consumedCents: 10000, grossReceivedCents: 9000, refundsCents: 1000, netReceivedCents: 8000, consumedItemCount: 3, receivedPaymentCount: 2, confirmedRefundCount: 1, basis: 'confirmation-date', source: 'bar-tabs' },
      barLegacy: { grossReceivedCents: 0, refundsCents: 0, netReceivedCents: 0, receivedEventCount: 0, refundEventCount: 0, basis: 'event-date', source: 'legacy-bar-events' },
    },
    warnings: [{ code: 'missing-price', count: 2, message: 'Há mensalidades a combinar na base ativa.' }],
  }
}
const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status, headers: { 'Content-Type': 'application/json' } })
const clients: QueryClient[] = []
function mount({ user = owner, path = '/?month=2026-11', direct = false }: { user?: AuthUser; path?: string; direct?: boolean } = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } }); clients.push(client)
  const auth: AuthContextValue = { user, isBootstrapping: false, signIn: async () => {}, signInWithGoogle: async () => {}, signOut: async () => {}, changePassword: async () => {}, completeFirstAccessWithGoogle: async () => {} }
  return { client, ...render(<QueryClientProvider client={client}><AuthContext.Provider value={auth}><MemoryRouter initialEntries={[path]}>{direct ? <OwnerOverviewPage /> : <DashboardPage />}</MemoryRouter></AuthContext.Provider></QueryClientProvider>) }
}
afterEach(() => { clients.splice(0).forEach(client => client.clear()); vi.restoreAllMocks() })

it('abre a visão dos donos sem depender dos cadastros carregados pelo painel operacional', async () => {
  const fetch = vi.spyOn(globalThis, 'fetch').mockResolvedValue(json(report()))
  mount()
  const school = await screen.findByRole('article', { name: 'Alunos' })
  expect(school).toHaveTextContent('2 alunos com matrícula ativa')
  expect(school).toHaveTextContent('3 matrícula(s) em 2 turma(s)')
  expect(within(school).getByRole('link', { name: /Ver aulas/ })).toHaveAttribute('href', '/escola')
  expect(screen.getByRole('article', { name: 'Mensalistas' })).toHaveTextContent('2 grupos com contrato ativo')
  // The read time is shown once, by the Bar block; the report repeats it only when the reading is stale.
  expect(screen.queryByText(/Atualizado em/)).not.toBeInTheDocument()
  expect(screen.getByText(/Há mensalidades a combinar/)).toBeVisible()
  expect(fetch).toHaveBeenCalledTimes(1)
  expect(String(fetch.mock.calls[0][0])).toBe('/api/v1/owner-overview?month=2026-11')
})

it('mostra primeiro o resumo do Bar, antes da base de alunos e do financeiro', async () => {
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(json(report())); mount()
  const bar = await screen.findByRole('region', { name: 'Resumo do Bar (teste)' })
  const school = await screen.findByRole('article', { name: 'Alunos' })
  expect(bar.compareDocumentPosition(school) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  expect(bar.compareDocumentPosition(screen.getByRole('heading', { name: /^Mês de/ })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
})

it('deixa os investimentos no fim, logo antes dos pontos para conferir', async () => {
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(json(report())); mount()
  const attention = await screen.findByRole('heading', { name: 'Pontos para conferir' })
  const investments = screen.getByRole('heading', { name: 'Investimentos dos sócios' })
  expect(screen.getByRole('heading', { name: 'Metas da semana' }).compareDocumentPosition(investments) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  expect(investments.compareDocumentPosition(attention) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
})

it('não repete o menu lateral nem mostra estimativas e o Bar antigo', async () => {
  const value = report(); value.finance.barLegacy = { grossReceivedCents: 125000, refundsCents: 20000, netReceivedCents: 105000, receivedEventCount: 5, refundEventCount: 1, basis: 'event-date', source: 'legacy-bar-events' }
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(json(value)); mount()
  await screen.findByRole('article', { name: 'Alunos' })
  expect(screen.queryByRole('navigation', { name: 'Acessos da gestão' })).not.toBeInTheDocument()
  expect(screen.queryByRole('link', { name: /Matrículas/ })).not.toBeInTheDocument()
  expect(screen.queryByText(/estimad/i)).not.toBeInTheDocument()
  expect(screen.queryByText('R$ 49.150,00')).not.toBeInTheDocument()
  expect(screen.queryByText(/Vendas anteriores do Bar/)).not.toBeInTheDocument()
  expect(screen.queryByText('R$ 1.050,00')).not.toBeInTheDocument()
})

it('resume o mês em mensalidades cobradas, recebidas e Bar líquido', async () => {
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(json(report())); mount()
  const month = await screen.findByRole('region', { name: 'Mês de novembro de 2026' })
  expect(month).toHaveTextContent('Mensalidades cobradasR$ 600,00')
  expect(month).toHaveTextContent('Mensalidades recebidasR$ 250,00')
  expect(month).toHaveTextContent('Falta receber R$ 350,00 · R$ 40,00 vencidos')
  expect(month).toHaveTextContent('Bar · recebido líquidoR$ 80,00')
})

it('mostra por aula e mensalista o que deveria receber, o que já foi pago e o que falta', async () => {
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(json(report())); mount()
  const school = await screen.findByRole('article', { name: 'Alunos' })
  expect(school).toHaveTextContent('Deveria receberR$ 450,00')
  expect(school).toHaveTextContent('Já pagaramR$ 150,00')
  expect(school).toHaveTextContent('Falta receberR$ 300,00')
  expect(school).toHaveTextContent('R$ 250,00 ainda sem cobrança lançada.')
  expect(school).toHaveTextContent('1 matrícula(s) com valor a combinar')
  expect(school).toHaveTextContent('R$ 50,00 recebidos de aulas avulsas')
  const rentals = screen.getByRole('article', { name: 'Mensalistas' })
  expect(rentals).toHaveTextContent('Deveria receberR$ 1.100,00')
  expect(rentals).toHaveTextContent('Já pagaramR$ 100,00')
  expect(rentals).toHaveTextContent('Falta receberR$ 1.000,00')
  expect(rentals).not.toHaveTextContent('aulas avulsas')
})

it('em outro mês usa só o que foi cobrado, sem projetar a base de hoje', async () => {
  const value = report(); value.month = '2026-10'
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(json(value)); mount({ path: '/?month=2026-10' })
  const school = await screen.findByRole('article', { name: 'Alunos' })
  expect(school).toHaveTextContent('Deveria receberR$ 200,00')
  expect(school).toHaveTextContent('Falta receberR$ 50,00')
  expect(school).not.toHaveTextContent('sem cobrança lançada')
  expect(school).not.toHaveTextContent('valor a combinar')
})

it('em outro mês sem cobrança lançada avisa em vez de mostrar zero', async () => {
  const value = report(); value.month = '2026-10'
  value.finance.rentals = { ...value.finance.rentals, billedCents: 0, receivedCents: 0, outstandingCents: 0, chargeCount: 0 }
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(json(value)); mount({ path: '/?month=2026-10' })
  const rentals = await screen.findByRole('article', { name: 'Mensalistas' })
  expect(rentals).toHaveTextContent('Sem cobranças lançadas em outubro de 2026.')
  expect(rentals).not.toHaveTextContent('Deveria receber')
  expect(rentals).not.toHaveTextContent('R$ 0,00')
  expect(screen.getByRole('article', { name: 'Alunos' })).toHaveTextContent('Deveria receberR$ 200,00')
})

it('ordena as metas de segunda a domingo e distingue pessoas, matrículas e grupos', async () => {
  const value = report(); value.weekdays[1].classes = 6; value.weekdays[1].enrollmentPlaces = 36
  value.school.activeClasses = 7; value.school.activeEnrollments = 37
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(json(value)); mount()
  const table = await screen.findByRole('table', { name: 'Metas por dia da semana' })
  expect(within(table).getAllByRole('rowheader').map(row => row.textContent)).toEqual(['Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado', 'Domingo', 'Total nas metas'])
  expect(within(table).getByRole('meter', { name: 'Aulas de Segunda-feira' })).toHaveAttribute('aria-valuetext', '6 de 5 · acima da meta')
  expect(within(table).getByRole('meter', { name: 'Vagas de Segunda-feira' })).toHaveAttribute('aria-valuetext', '36 de 30 · acima da meta')
  expect(within(table).getByText('37 de 150')).toBeInTheDocument()
  expect(within(table).getByText('2 de 14')).toBeInTheDocument()
})

it('preserva aulas reais no fim de semana sem incluí-las nas metas de segunda a sexta', async () => {
  const value = report()
  value.weekdays[6] = { ...value.weekdays[6], classes: 1, enrollmentPlaces: 2, rentalGroups: 1 }
  value.weekdays[0] = { ...value.weekdays[0], classes: 1, enrollmentPlaces: 1, rentalGroups: 1 }
  value.school = { ...value.school, activeStudents: 5, activeClasses: 4, activeEnrollments: 6 }
  value.rentals.activeGroups = 4
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(json(value)); mount()
  const school = await screen.findByRole('article', { name: 'Alunos' })
  expect(school).toHaveTextContent('5 alunos com matrícula ativa')
  expect(school).toHaveTextContent('6 matrícula(s) em 4 turma(s)')
  const table = screen.getByRole('table', { name: 'Metas por dia da semana' })
  for (const day of ['Sábado', 'Domingo']) {
    const row = within(table).getByRole('rowheader', { name: day }).closest('tr')!
    const cells = within(row).getAllByRole('cell')
    expect(cells[0]).toHaveTextContent('1Sem meta')
    expect(cells[1]).toHaveTextContent(`${day === 'Sábado' ? 2 : 1}Sem meta`)
    expect(within(row).getAllByRole('meter')).toHaveLength(1)
    expect(within(row).getByRole('meter', { name: `Mensalistas de ${day}` })).toHaveAttribute('aria-valuetext', '1 de 2')
  }
  expect(within(table).getByText('3 de 150')).toBeInTheDocument()
  expect(within(table).getByText('2 de 25')).toBeInTheDocument()
  expect(within(table).getByText('4 de 14')).toBeInTheDocument()
})

it('só mostra números depois de uma resposta válida', async () => {
  let resolve!: (response: Response) => void
  vi.spyOn(globalThis, 'fetch').mockImplementation(() => new Promise<Response>(done => { resolve = done })); mount()
  expect(screen.getByText('Carregando a visão geral da arena…')).toBeInTheDocument()
  expect(screen.queryByText('R$ 0,00')).not.toBeInTheDocument()
  await act(async () => resolve(json(report())))
  expect(await screen.findByRole('article', { name: 'Alunos' })).toBeVisible()
})

it.each([
  { ...owner, canManageStaff: false },
  { ...owner, roles: ['Operations'] as AuthUser['roles'] },
  { ...owner, requiresFirstAccess: true },
])('não consulta nem mostra o painel gerencial sem a capacidade de dono: %j', async user => {
  const fetch = vi.spyOn(globalThis, 'fetch'); const { container } = mount({ user, direct: true })
  await act(async () => {})
  expect(fetch).not.toHaveBeenCalled()
  expect(container).toBeEmptyDOMElement()
})

it('troca a competência sem apresentar números do mês anterior como se fossem do mês escolhido', async () => {
  let resolveDecember!: (response: Response) => void
  const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation(input => String(input).endsWith('2026-12') ? new Promise<Response>(done => { resolveDecember = done }) : Promise.resolve(json(report())))
  mount(); await screen.findByRole('article', { name: 'Alunos' })
  fireEvent.change(screen.getByLabelText('Mês'), { target: { value: '2026-12' } })
  expect(await screen.findByText('Carregando a visão geral da arena…')).toBeInTheDocument()
  expect(screen.queryByRole('table', { name: 'Metas por dia da semana' })).not.toBeInTheDocument()
  const december = report(); december.month = '2026-12'; december.finance.school.billedCents = 76543
  await act(async () => resolveDecember(json(december)))
  expect(await screen.findByRole('region', { name: 'Mês de dezembro de 2026' })).toHaveTextContent('Mensalidades cobradasR$ 1.165,43')
  expect(screen.getByText(/Base ativa em 20\/11\/2026/)).toBeVisible()
  expect(String(fetch.mock.calls[1][0])).toBe('/api/v1/owner-overview?month=2026-12')
})

it('não consulta competência inválida e permite corrigi-la pelo campo', async () => {
  const fetch = vi.spyOn(globalThis, 'fetch').mockResolvedValue(json(report())); mount({ path: '/?month=2026-13' })
  expect(screen.getByRole('alert')).toHaveTextContent('Escolha uma competência válida')
  expect(fetch).not.toHaveBeenCalled()
  fireEvent.change(screen.getByLabelText('Mês'), { target: { value: '2026-11' } })
  expect(await screen.findByRole('article', { name: 'Alunos' })).toBeVisible()
  expect(fetch).toHaveBeenCalledTimes(1)
})

it('mantém a leitura anterior com aviso quando a atualização falha', async () => {
  const fetch = vi.spyOn(globalThis, 'fetch').mockResolvedValue(json(report())); mount()
  await screen.findByRole('article', { name: 'Alunos' }); fetch.mockResolvedValue(json({ message: 'Indisponível' }, 503))
  await userEvent.click(screen.getByRole('button', { name: 'Atualizar' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('A última leitura está preservada')
  expect(screen.getByRole('article', { name: 'Alunos' })).toHaveTextContent('2 alunos com matrícula ativa')
  expect(screen.getByText(/Última leitura preservada 20\/11\/2026/)).toBeVisible()
  expect(screen.getByRole('button', { name: 'Tentar novamente' })).toBeVisible()
})

it('oculta números antigos se uma nova consulta recebe acesso negado', async () => {
  const fetch = vi.spyOn(globalThis, 'fetch').mockResolvedValue(json(report())); mount()
  await screen.findByRole('article', { name: 'Alunos' }); fetch.mockResolvedValue(json({ message: 'Acesso negado' }, 403))
  await userEvent.click(screen.getByRole('button', { name: 'Atualizar' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Sua conta não possui acesso')
  expect(screen.queryByRole('article', { name: 'Alunos' })).not.toBeInTheDocument()
  expect(screen.queryByText('2 alunos com matrícula ativa')).not.toBeInTheDocument()
})

it.each([{ month: '2026-11' }, { ...report(), month: '2026-10' }])('uma resposta incompleta ou de outra competência não vira zero: %j', async value => {
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(json(value)); mount()
  expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível carregar a visão geral')
  expect(screen.queryByRole('table')).not.toBeInTheDocument()
  expect(screen.queryByText('R$ 0,00')).not.toBeInTheDocument()
  await waitFor(() => expect(screen.getByRole('button', { name: 'Atualizar' })).toBeEnabled())
})

it.each(['fuso diferente', 'meta zero', 'vagas negativas', 'contagem financeira negativa'])('recusa indicadores incoerentes: %s', async scenario => {
  const value = report()
  if (scenario === 'fuso diferente') value.timeZone = 'UTC'
  if (scenario === 'meta zero') value.targets.weeklyPlaces = 0
  if (scenario === 'vagas negativas') value.weekdays[1].enrollmentPlaces = -1
  if (scenario === 'contagem financeira negativa') value.finance.barLegacy.refundEventCount = -1
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(json(value)); mount()
  expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível carregar a visão geral')
  expect(screen.queryByRole('meter')).not.toBeInTheDocument()
  expect(screen.queryByRole('table')).not.toBeInTheDocument()
})
