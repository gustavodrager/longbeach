import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { apiFetch } from '../../lib/http'
import { canManageStaff, hasPermission } from '../auth/access'
import { useAuth } from '../auth/authContext'
import type { ExpenseList } from '../finance/expenses'
import type { OwnerOverview } from './ownerOverviewApi'

const currency = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
const money = (cents: number) => currency.format(cents / 100)
const monthName = (value: string) => new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${value}-01T12:00:00Z`))
const capitalized = (value: string) => value.charAt(0).toUpperCase() + value.slice(1)

type Paid = { amount: number; records: number }

// The month's dues follow the same rule as the students and monthly groups cards below, so the figures agree:
// in the current month, active agreements not charged yet are still expected.
function totalsOf(report: OwnerOverview) {
  const { school, rentals, otherSchool, bar } = report.finance
  const current = report.asOfDate.slice(0, 7) === report.month
  const notBilled = current
    ? Math.max(0, report.school.knownMonthlyCents - school.billedCents) + Math.max(0, report.rentals.knownMonthlyCents - rentals.billedCents)
    : 0
  const dues = school.billedCents + rentals.billedCents + notBilled
  const duesReceived = school.receivedCents + rentals.receivedCents
  return {
    current, dues, duesReceived,
    duesPending: school.outstandingCents + rentals.outstandingCents + notBilled,
    duesOverdue: school.overdueCents + rentals.overdueCents,
    revenue: dues + otherSchool.billedCents + bar.consumedCents,
    received: duesReceived + otherSchool.receivedCents + bar.netReceivedCents,
  }
}

function periodOf(report: OwnerOverview) {
  const [year, month] = report.month.split('-').map(Number)
  const last = new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10)
  const current = report.asOfDate.slice(0, 7) === report.month
  return { from: `${report.month}-01`, to: current ? report.asOfDate : last }
}

/**
 * The month in money, first on the owners' overview: what was billed, what came in, what went out and what is open.
 * The report comes from the page, which already withholds it when access is denied.
 */
export function OwnerFinanceSummary({ report }: { report: OwnerOverview }) {
  const { user } = useAuth()
  const finance = hasPermission(user, 'finance:read')
  const period = periodOf(report)
  const actor = `${user?.id}:${[...(user?.roles ?? []), ...(user?.permissions ?? [])].sort().join(',')}`
  const paid = useQuery({
    queryKey: ['expenses', 'paid-summary', actor, period.from, period.to], enabled: finance, retry: false, refetchInterval: 60_000,
    queryFn: async () => {
      const result = await apiFetch<Paid>(`/api/v1/expenses/paid-summary?${new URLSearchParams(period)}`)
      if (!result || !Number.isFinite(result.amount) || !Number.isSafeInteger(result.records)) throw new Error('Resumo de pagamentos incompleto.')
      return result
    },
  })
  const open = useQuery({
    queryKey: ['expenses', 'overview-open', actor], enabled: finance, retry: false, refetchInterval: 60_000,
    queryFn: async () => {
      const page = await apiFetch<ExpenseList>('/api/v1/expenses?pageSize=1')
      if (!page?.summary || !Number.isFinite(page.summary.outstandingAmount)) throw new Error('Contas em aberto incompletas.')
      return page.summary
    },
  })
  if (!canManageStaff(user)) return null

  const totals = totalsOf(report)
  const paidCents = paid.data && !paid.isError ? Math.round(paid.data.amount * 100) : null
  const result = paidCents === null ? null : totals.received - paidCents
  const waiting = (failed: boolean) => failed ? 'Falha ao carregar' : 'Carregando…'
  const openData = open.isError ? undefined : open.data
  const onlyPartners = Boolean(openData && openData.partnerAmount > 0 && openData.partnerAmount >= openData.outstandingAmount)
  const { bar, otherSchool } = report.finance
  // One source per line: it stays readable in the narrow columns of a phone.
  const parts = (dues: number, barValue: number, other: number) =>
    [['Mensalidades', dues], ['Bar', barValue], ['Avulsas', other] as const].filter(([name, value]) => name !== 'Avulsas' || Number(value) > 0)
      .map(([name, value]) => <span key={name}>{name} {money(Number(value))}</span>)

  return <section className="owner-section owner-summary" aria-labelledby="owner-summary-heading">
    <div className="owner-section-heading">
      <div><h2 id="owner-summary-heading">Resumo financeiro</h2><p>{capitalized(monthName(report.month))}{totals.current ? ', até hoje' : ''}.</p></div>
      <Link className="owner-detail-link" to="/financeiro/controle-mensal">Abrir financeiro <span aria-hidden="true">→</span></Link>
    </div>
    <div className="owner-summary-card">
      <dl className="owner-summary-figures">
        <div><dt>Faturamento</dt><dd><strong>{money(totals.revenue)}</strong><small>{parts(totals.dues, bar.consumedCents, otherSchool.billedCents)}</small></dd></div>
        <div><dt>Recebido</dt><dd><strong>{money(totals.received)}</strong><small>{parts(totals.duesReceived, bar.netReceivedCents, otherSchool.receivedCents)}</small></dd></div>
        {finance && <div><dt>Despesas registradas</dt><dd><strong>{paidCents === null ? waiting(paid.isError) : money(paidCents)}</strong>
          <small>{paid.data && !paid.isError ? (paid.data.records === 1 ? '1 pagamento no período' : `${paid.data.records} pagamentos no período`) : 'Pagas no período'}</small></dd></div>}
        {finance && <div className={`owner-summary-result${result !== null && result < 0 ? ' is-negative' : ''}`}><dt>Recebido menos despesas</dt><dd><strong>{result === null ? waiting(paid.isError) : money(result)}</strong>
          <small>{result !== null && result < 0 ? 'Saiu mais do que entrou' : 'Só as despesas registradas; não é o lucro'}</small></dd></div>}
      </dl>
      <ul className="owner-summary-open">
        <li><Link to="/financeiro/a-receber"><span>Falta receber de mensalidades</span><strong>{money(totals.duesPending)}</strong>
          <small>{totals.duesOverdue > 0 ? `${money(totals.duesOverdue)} vencidos` : 'Nada vencido'}</small></Link></li>
        {finance && <li><Link to="/financeiro/despesas"><span>{onlyPartners ? 'A devolver aos sócios, hoje' : 'Contas a pagar, hoje'}</span><strong>{openData ? money(Math.round(openData.outstandingAmount * 100)) : waiting(open.isError)}</strong>
          <small>{!openData || onlyPartners ? 'Todos os vencimentos' : openData.partnerAmount > 0 ? `${money(Math.round(openData.partnerAmount * 100))} a devolver aos sócios` : openData.overdueAmount > 0 ? `${money(Math.round(openData.overdueAmount * 100))} vencidas` : 'Todos os vencimentos'}</small></Link></li>}
      </ul>
    </div>
    <p className="owner-note">Despesas: só o que está registrado no sistema. Investimentos dos sócios ficam fora deste resumo.</p>
  </section>
}
