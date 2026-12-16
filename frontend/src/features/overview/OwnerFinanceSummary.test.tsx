import { cleanup, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { AuthContext, type AuthContextValue } from '../auth/authContext'
import type { AuthUser } from '../auth/types'
import { OwnerFinanceSummary } from './OwnerFinanceSummary'
import type { OwnerOverview } from './ownerOverviewApi'

const owner: AuthUser = { id: 'owner-finance-test', name: 'Dono de teste', email: 'owner@example.test', roles: ['Manager'], permissions: [], canManageStaff: true }
const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status, headers: { 'Content-Type': 'application/json' } })
const clients: QueryClient[] = []
const cohort = (billedCents: number, receivedCents: number, overdueCents = 0) => ({ billedCents, receivedCents, outstandingCents: billedCents - receivedCents, overdueCents, chargeCount: 1, partiallyPaidCount: 0, manualPaidCount: 0, overdueChargeCount: overdueCents ? 1 : 0, basis: 'competence' })
const goal = { estimatedMonthlyCents: 0, averageMonthlyCents: 0, sampleCount: 0, priceReference: 'missing', usesFallback: false }
const bar = (consumedCents: number, netReceivedCents: number) => ({ consumedCents, netReceivedCents, grossReceivedCents: netReceivedCents, refundsCents: 0, consumedItemCount: 1, receivedPaymentCount: 1, confirmedRefundCount: 0, basis: 'confirmation-date', source: 'bar-tabs' })
function report(month = '2026-12') {
  return {
    month, asOfDate: '2026-12-13', queriedAtUtc: '2026-12-13T15:00:00Z', timeZone: 'America/Sao_Paulo',
    school: { activeStudents: 2, activeEnrollments: 2, activeClasses: 1, knownMonthlyCents: 45000, priceSampleCount: 1, missingPriceCount: 0 },
    rentals: { activeGroups: 1, knownMonthlyCents: 110000, priceSampleCount: 1, missingPriceCount: 0 },
    recurring: { knownMonthlyCents: 155000, missingPriceCount: 0, schoolTargetMonthlyCents: null, rentalTargetMonthlyCents: null, targetMonthlyCents: null, barTargetMonthlyCents: null },
    targets: { classesPerWeekday: 5, placesPerClass: 6, rentalGroupsPerWeekday: 2, weeklyClasses: 25, weeklyPlaces: 150, weeklyRentalGroups: 14 },
    weekdays: Array.from({ length: 7 }, (_, weekDay) => ({ weekDay, classes: 0, enrollmentPlaces: 0, rentalGroups: 0, schoolGoal: goal, rentalGoal: goal })),
    finance: {
      school: cohort(20000, 15000, 4000), rentals: cohort(40000, 10000), otherSchool: { ...cohort(7000, 5000), basis: 'due-date' },
      bar: bar(100000, 80000),
      barLegacy: { grossReceivedCents: 999999, refundsCents: 0, netReceivedCents: 999999, receivedEventCount: 1, refundEventCount: 0, basis: 'event-date', source: 'legacy-bar-events' },
    },
    warnings: [],
  }
}
const partialControl = { month: '2026-12', version: 1, notes: 'Dezembro só com o extrato do C6 de 01/12 a 14/12. Não inclui o Bar.', updatedAtUtc: '2026-12-16T17:00:00Z',
  lines: [{ direction: 'Receita', amountCents: 987800 }, { direction: 'Despesa', amountCents: 615496 }] }
function routed({ month, paid = 300, failing = '', open = { outstandingAmount: 4703.34, overdueAmount: 0, partnerAmount: 4703.34, outstandingCount: 20 }, control = null as unknown }: { month?: string; paid?: number; failing?: string; open?: object; control?: unknown } = {}) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async input => {
    const url = String(input)
    if (url.includes('/api/v1/expenses/paid-summary')) return failing === 'paid' ? json({}, 500) : json({ amount: paid, records: 2 })
    if (url.includes('/api/v1/expenses?')) return json({ summary: open })
    if (url.includes('/api/v1/financial-history/monthly-controls')) return failing === 'control' ? json({}, 500) : json({ month: '2026-12', months: ['2026-12'], control })
    return json({ message: 'unexpected' }, 404)
  })
}
function mount(month = '2026-12') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } }); clients.push(client)
  const auth = { user: owner, isBootstrapping: false } as unknown as AuthContextValue
  return render(<QueryClientProvider client={client}><AuthContext.Provider value={auth}><MemoryRouter><OwnerFinanceSummary report={report(month) as unknown as OwnerOverview} /></MemoryRouter></AuthContext.Provider></QueryClientProvider>)
}
afterEach(() => { clients.splice(0).forEach(client => client.clear()); vi.restoreAllMocks() })

const section = () => screen.findByRole('region', { name: 'Resumo financeiro' })

it('soma no mês atual o que foi faturado, recebido e pago, sem o Bar antigo', async () => {
  const fetch = routed(); mount()
  const summary = await section()
  // Dues 450 + 1.100 (agreements still to be charged count), one-off classes 70 and Bar 1.000.
  expect(await screen.findByText('R$ 2.620,00')).toBeVisible()
  expect(summary).toHaveTextContent('FaturamentoR$ 2.620,00Mensalidades R$ 1.550,00Bar R$ 1.000,00Avulsas R$ 70,00')
  expect(summary).toHaveTextContent('RecebidoR$ 1.100,00')
  expect(await screen.findByText('R$ 800,00')).toBeVisible() // result: 1.100 - 300
  expect(summary).toHaveTextContent('Despesas registradasR$ 300,002 pagamentos no período')
  expect(summary).toHaveTextContent('Falta receber de mensalidadesR$ 1.300,00R$ 40,00 vencidos')
  expect(await screen.findByText('A devolver aos sócios, hoje')).toBeVisible()
  expect(summary).toHaveTextContent('R$ 4.703,34')
  expect(summary).not.toHaveTextContent('9.999,99')
  expect(fetch.mock.calls.map(call => String(call[0]))).toContain('/api/v1/expenses/paid-summary?from=2026-12-01&to=2026-12-13')
})

it('em outro mês usa o mês inteiro e só o que foi cobrado', async () => {
  const fetch = routed({ month: '2026-11' }); mount('2026-11')
  const summary = await section()
  expect(await screen.findByText('R$ 1.670,00')).toBeVisible() // 600 + 70 + 1.000
  expect(summary).not.toHaveTextContent('até hoje')
  expect(fetch.mock.calls.map(call => String(call[0]))).toContain('/api/v1/expenses/paid-summary?from=2026-11-01&to=2026-11-30')
})

it('mostra resultado negativo com aviso em texto', async () => {
  routed({ paid: 2000 }); mount()
  expect(await screen.findByText('Saiu mais do que entrou')).toBeVisible()
  expect(screen.getByText('-R$ 900,00')).toBeVisible()
})

it('não inventa resultado quando as despesas falham e mantém o faturamento', async () => {
  routed({ failing: 'paid' }); mount()
  const summary = await section()
  expect(await screen.findAllByText('Falha ao carregar')).toHaveLength(2)
  expect(summary).toHaveTextContent('FaturamentoR$ 2.620,00')
})

it('destaca o valor vencido nas contas a pagar sem esconder o que é dos sócios', async () => {
  routed({ open: { outstandingAmount: 12495.78, overdueAmount: 12495.78, partnerAmount: 5019.16, outstandingCount: 31 } }); mount()
  const summary = await section()
  expect(await screen.findByText('R$ 12.495,78 vencidas · ver quais')).toBeVisible()
  expect(summary).toHaveTextContent('R$ 5.019,16 a devolver aos sócios')
  expect(screen.getByText('Contas a pagar, hoje').closest('li')).toHaveClass('is-alert')
})

it('mostra o controle mensal parcial com a explicação e o resultado', async () => {
  routed({ control: partialControl }); mount()
  const summary = await section()
  const heading = await screen.findByRole('heading', { name: /Controle mensal/ })
  expect(heading).toHaveTextContent('Parcial')
  expect(summary).toHaveTextContent('ReceitasR$ 9.878,00')
  expect(summary).toHaveTextContent('DespesasR$ 6.154,96')
  expect(summary).toHaveTextContent('ResultadoR$ 3.723,04')
  expect(screen.getByText(/Não inclui o Bar/)).toBeInTheDocument()
  expect(screen.getByRole('link', { name: /Abrir controle mensal/ })).toHaveAttribute('href', '/financeiro/controle-mensal?month=2026-12')
})

it('sem controle do mês ou com falha na consulta, o bloco do controle não aparece', async () => {
  routed(); mount()
  await section(); await screen.findByText('R$ 800,00')
  expect(screen.queryByRole('heading', { name: /Controle mensal/ })).not.toBeInTheDocument()
  cleanup(); vi.restoreAllMocks()
  routed({ control: partialControl, failing: 'control' }); mount()
  await section(); await screen.findByText('R$ 800,00')
  expect(screen.queryByRole('heading', { name: /Controle mensal/ })).not.toBeInTheDocument()
})
