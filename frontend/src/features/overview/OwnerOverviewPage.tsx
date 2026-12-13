import { Link, useSearchParams } from 'react-router-dom'
import { ApiError } from '../../lib/http'
import { today } from '../../pages/arenaUi'
import { canManageStaff } from '../auth/access'
import { useAuth } from '../auth/authContext'
import { OwnerBarSummary } from './OwnerBarSummary'
import { OwnerInvestmentsSummary } from './OwnerInvestmentsSummary'
import { useOwnerOverview, validOverviewMonth, type OwnerOverview } from './ownerOverviewApi'
import './owner-overview.css'

const currency = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
const number = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 })
const dateLabel = (value: string) => value.split('-').reverse().join('/')
const monthLabel = (value: string) => new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${value}-01T12:00:00Z`))
const money = (cents: number) => currency.format(cents / 100)
const weekdays = ['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado']
const weekdayOrder = [1, 2, 3, 4, 5, 6, 0]
const isSchoolGoalDay = (day: number) => day >= 1 && day <= 5
const schoolGoalTotals = (report: OwnerOverview) => report.weekdays.filter(row => isSchoolGoalDay(row.weekDay))
  .reduce((total, row) => ({ classes: total.classes + row.classes, enrollments: total.enrollments + row.enrollmentPlaces }), { classes: 0, enrollments: 0 })

function GoalProgress({ value, target, label }: { value: number; target: number; label: string }) {
  if (target <= 0) return <div className="owner-goal-progress"><strong>{number.format(value)}</strong><small>Sem meta</small></div>
  return <div className="owner-goal-progress">
    <span><strong>{number.format(value)}</strong> <span>de {number.format(target)}</span></span>
    <div className="owner-goal-track" role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={target} aria-valuenow={Math.min(value, target)} aria-valuetext={`${number.format(value)} de ${number.format(target)}${value > target ? ' · acima da meta' : ''}`}>
      <span style={{ width: `${target > 0 ? Math.min(100, Math.max(0, value / target * 100)) : 0}%` }} />
    </div>
  </div>
}

// No mês atual, quem está ativo e ainda não teve a cobrança lançada também entra no que se deveria receber;
// nos outros meses a base de hoje não vale, e a conta usa só o que foi cobrado.
function MonthlyFees({ report, segment, missing }: { report: OwnerOverview; segment: 'school' | 'rentals'; missing: (count: number) => string }) {
  const finance = report.finance[segment]
  const current = report.asOfDate.slice(0, 7) === report.month
  const contract = segment === 'school' ? report.school : report.rentals
  const notBilled = current ? Math.max(0, contract.knownMonthlyCents - finance.billedCents) : 0
  const pending = finance.outstandingCents + notBilled
  const other = report.finance.otherSchool.receivedCents
  // Fora do mês atual, zero cobrado não quer dizer que ninguém devia: só não há o que mostrar.
  const nothingBilled = !current && finance.billedCents === 0
  return <>
    {nothingBilled ? <p className="owner-fees-empty">Sem cobranças lançadas em {monthLabel(report.month)}.</p> : <dl className="owner-fees">
      <div><dt>Deveria receber</dt><dd>{money(finance.billedCents + notBilled)}</dd></div>
      <div><dt>Já pagaram</dt><dd>{money(finance.receivedCents)}</dd></div>
      <div><dt>Falta receber</dt><dd>{money(pending)}</dd></div>
    </dl>}
    <ul className="owner-fees-notes">
      {!nothingBilled && <li>Mensalidades de {monthLabel(report.month)}.</li>}
      {finance.overdueCents > 0 && <li>{money(finance.overdueCents)} vencidos.</li>}
      {notBilled > 0 && <li>{money(notBilled)} ainda sem cobrança lançada.</li>}
      {current && contract.missingPriceCount > 0 && <li>{missing(contract.missingPriceCount)}</li>}
      {segment === 'school' && other > 0 && <li>Além disso, {money(other)} recebidos de aulas avulsas e experimentais.</li>}
    </ul>
  </>
}

function ActiveBase({ report }: { report: OwnerOverview }) {
  const { school, rentals } = report
  return <section className="owner-section" aria-labelledby="owner-base-heading">
    <div className="owner-section-heading"><div><h2 id="owner-base-heading">Alunos e mensalistas</h2><p>Base ativa em {dateLabel(report.asOfDate)}; valores do mês escolhido.</p></div></div>
    <div className="owner-base-grid">
      <article className="owner-base-card" aria-labelledby="owner-school-heading">
        <div className="owner-card-top"><h3 id="owner-school-heading">Alunos</h3><Link to="/escola">Ver aulas <span aria-hidden="true">→</span></Link></div>
        <p className="owner-big-number"><strong>{number.format(school.activeStudents)}</strong>{' '}<span>alunos com matrícula ativa</span></p>
        <p className="owner-base-explanation">{number.format(school.activeEnrollments)} matrícula(s) em {number.format(school.activeClasses)} turma(s).</p>
        <MonthlyFees report={report} segment="school" missing={count => `${number.format(count)} matrícula(s) com valor a combinar, fora da conta.`} />
      </article>
      <article className="owner-base-card" aria-labelledby="owner-rentals-heading">
        <div className="owner-card-top"><h3 id="owner-rentals-heading">Mensalistas</h3><Link to="/mensalistas">Ver mensalistas <span aria-hidden="true">→</span></Link></div>
        <p className="owner-big-number"><strong>{number.format(rentals.activeGroups)}</strong>{' '}<span>grupos com contrato ativo</span></p>
        <MonthlyFees report={report} segment="rentals" missing={count => `${number.format(count)} grupo(s) com valor a combinar, fora da conta.`} />
      </article>
    </div>
  </section>
}

function FinancialOverview({ report }: { report: OwnerOverview }) {
  const { school, rentals, bar } = report.finance
  const billed = school.billedCents + rentals.billedCents
  const received = school.receivedCents + rentals.receivedCents
  const outstanding = school.outstandingCents + rentals.outstandingCents
  const overdue = school.overdueCents + rentals.overdueCents
  return <section className="owner-section" aria-labelledby="owner-finance-heading">
    <div className="owner-section-heading"><div><h2 id="owner-finance-heading">Mês de {monthLabel(report.month)}</h2></div></div>
    <dl className="owner-bar-metrics owner-month-metrics">
      <div><dt>Mensalidades cobradas</dt><dd>{money(billed)}<small>Aulas e mensalistas</small></dd></div>
      <div><dt>Mensalidades recebidas</dt><dd>{money(received)}<small>{outstanding > 0 ? `Falta receber ${money(outstanding)}${overdue > 0 ? ` · ${money(overdue)} vencidos` : ''}` : 'Nenhuma cobrança em aberto'}</small></dd></div>
      <div className="owner-bar-net"><dt>Bar · recebido líquido</dt><dd>{money(bar.netReceivedCents)}<small>Recebimentos menos estornos</small></dd></div>
    </dl>
  </section>
}

function WeeklyGoals({ report }: { report: OwnerOverview }) {
  const { targets } = report
  const schoolGoals = schoolGoalTotals(report)
  const rows = weekdayOrder.map(day => report.weekdays.find(row => row.weekDay === day)!)
  const placesPerDay = targets.classesPerWeekday * targets.placesPerClass
  return <section className="owner-section" aria-labelledby="owner-goals-heading">
    <div className="owner-section-heading"><div><h2 id="owner-goals-heading">Metas da semana</h2><p>Aulas de segunda a sexta: {targets.classesPerWeekday} turmas por dia e {targets.placesPerClass} vagas por turma. Mensalistas: {targets.rentalGroupsPerWeekday} grupos por dia.</p></div></div>
    <div className="owner-goals-card"><table className="owner-goals-table" aria-label="Metas por dia da semana"><thead><tr><th scope="col">Dia da semana</th><th scope="col">Aulas recorrentes</th><th scope="col">Vagas ocupadas</th><th scope="col">Grupos mensalistas</th></tr></thead><tbody>{rows.map(row => <tr key={row.weekDay}>
      <th scope="row">{weekdays[row.weekDay]}</th>
      <td data-label="Aulas"><GoalProgress value={row.classes} target={isSchoolGoalDay(row.weekDay) ? targets.classesPerWeekday : 0} label={`Aulas de ${weekdays[row.weekDay]}`} /></td>
      <td data-label="Vagas"><GoalProgress value={row.enrollmentPlaces} target={isSchoolGoalDay(row.weekDay) ? placesPerDay : 0} label={`Vagas de ${weekdays[row.weekDay]}`} /></td>
      <td data-label="Mensalistas"><GoalProgress value={row.rentalGroups} target={targets.rentalGroupsPerWeekday} label={`Mensalistas de ${weekdays[row.weekDay]}`} /></td>
    </tr>)}</tbody><tfoot><tr><th scope="row">Total nas metas</th><td data-label="Aulas"><strong>{number.format(schoolGoals.classes)} de {targets.weeklyClasses}</strong><small>Segunda a sexta</small></td><td data-label="Vagas"><strong>{number.format(schoolGoals.enrollments)} de {targets.weeklyPlaces}</strong><small>Segunda a sexta</small></td><td data-label="Mensalistas"><strong>{number.format(report.rentals.activeGroups)} de {targets.weeklyRentalGroups}</strong><small>Segunda a domingo</small></td></tr></tfoot></table></div>
  </section>
}

export function OwnerOverviewPage() {
  const { user } = useAuth()
  const [params, setParams] = useSearchParams()
  const month = params.get('month') ?? today().slice(0, 7)
  const validMonth = validOverviewMonth(month)
  const query = useOwnerOverview(month)
  if (!canManageStaff(user)) return null
  const denied = query.error instanceof ApiError && [401, 403].includes(query.error.status)
  const report = denied ? undefined : query.data
  const changeMonth = (value: string) => {
    if (!validOverviewMonth(value)) return
    const next = new URLSearchParams(params); next.set('month', value)
    setParams(next, { preventScrollReset: true })
  }
  return <main className="operation-page arena-page owner-overview">
    <header className="owner-heading"><div><h1>Visão geral</h1></div><div className="owner-header-actions"><label className="owner-month-field">Mês<input type="month" value={validMonth ? month : ''} min="2000-01" max="2099-12" onChange={event => changeMonth(event.target.value)} /></label><button type="button" className="secondary-link" disabled={query.isFetching || !validMonth} onClick={() => void query.refetch()}>{query.isFetching ? 'Atualizando…' : 'Atualizar'}</button></div></header>
    <OwnerBarSummary />
    {!validMonth && <p role="alert" className="owner-message owner-error">Escolha uma competência válida para consultar o painel.</p>}
    {validMonth && query.isPending && <p role="status" className="owner-message">Carregando a visão geral da arena…</p>}
    {query.isError && <div role="alert" className="owner-message owner-error"><p>{report ? 'Não foi possível atualizar. A última leitura está preservada e pode estar desatualizada.' : denied ? 'Sua conta não possui acesso à visão dos donos.' : 'Não foi possível carregar a visão geral. Tente novamente.'}</p>{!denied && <button type="button" className="secondary-link" disabled={query.isFetching} onClick={() => void query.refetch()}>Tentar novamente</button>}</div>}
    {report && <><p className="owner-read-at" role="status">{query.isError ? 'Última leitura preservada' : 'Atualizado em'} {new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: report.timeZone }).format(new Date(report.queriedAtUtc))} · horário de São Paulo.</p>
      <ActiveBase report={report} />
      <FinancialOverview report={report} />
      <WeeklyGoals report={report} />
    </>}
    <OwnerInvestmentsSummary />
    {report && <section className="owner-section owner-attention" aria-labelledby="owner-attention-heading"><div className="owner-section-heading"><div><h2 id="owner-attention-heading">Pontos para conferir</h2></div></div>{report.warnings.length > 0 ? <ul>{report.warnings.map((warning, index) => <li key={`${warning.code}:${index}`}><span className="owner-warning-count">{number.format(warning.count)}</span><span>{warning.message}</span></li>)}</ul> : <p className="owner-note">Nenhum ponto de conferência identificado nesta leitura.</p>}</section>}
  </main>
}
