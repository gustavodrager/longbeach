import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { Disclosure } from '../../components/managementUi'
import { Empty, Field, Heading, NoAccess, Search, Status, currency, displayDate, today, useFilters } from '../../pages/arenaUi'
import { useOperations } from '../operations/DemoDataProvider'
import { buildReceivables, dueSoonDays, filterLines, type ReceivableLine } from './receivables'
import './receivables.css'

const sum = (lines: ReceivableLine[]) => lines.reduce((total, item) => total + Math.round(item.entry.amount * 100), 0) / 100
const lateLabel = (days: number) => `${days} ${days === 1 ? 'dia' : 'dias'} de atraso`

/** A receber e inadimplência por cliente (ADR-029, T3). Para registrar o recebimento, abre o lançamento (T1). */
export function ReceivablesPage() {
  const data = useOperations(); const filters = useFilters(); const day = today()
  const view = useMemo(() => buildReceivables({
    financeEntries: data.financeEntries, reservations: data.reservations, enrollments: data.enrollments,
    students: data.students, rentalGroups: data.rentalGroups, rentalMonths: data.rentalMonths
  }, day), [data.financeEntries, data.reservations, data.enrollments, data.students, data.rentalGroups, data.rentalMonths, day])
  if (!data.canRead('financeEntries')) return <NoAccess />
  const range = (['overdue', 'soon'].includes(filters.params.get('range') ?? '') ? filters.params.get('range') : '') as '' | 'overdue' | 'soon'
  const origin = filters.params.get('origin') ?? ''
  const filter = { range, origin, query: filters.query }
  const groups = view.groups.map(group => ({ group, lines: filterLines(group.lines, filter) })).filter(item => item.lines.length)
  const withoutCustomer = filterLines(view.withoutCustomer, filter)
  const canWrite = data.canWrite('financeEntries')
  const loading = data.persistenceStatus === 'connecting' && !data.dataUpdatedAt
  const failed = data.persistenceStatus === 'error'
  const entryHref = (id: string) => filters.href(`/financeiro/${id}`)
  const lineRow = (item: ReceivableLine) => <li key={item.entry.id} className={item.overdue ? 'receivable-late' : undefined}>
    <div><Link to={entryHref(item.entry.id)}>{item.entry.name}</Link>
      <small>{item.entry.origin} · vence {displayDate(item.entry.dueDate)}{item.overdue && <> · <strong>{lateLabel(item.daysLate)}</strong></>}</small></div>
    <strong>{currency(item.entry.amount)}</strong>
    {canWrite && <Link className="secondary-link" to={entryHref(item.entry.id)}>Registrar recebimento →</Link>}
  </li>

  return <main className="operation-page arena-page finance-clean receivables-page">
    <Heading eyebrow="" title="A receber" description="Quanto cada cliente deve e há quanto tempo. Vencido é lançamento a receber, pendente, com vencimento anterior a hoje; não há juros nem multa." />
    {failed && <p role="alert" className="receivables-error">{data.persistenceMessage || 'Não foi possível carregar os dados. Atualize a página.'}</p>}
    {loading ? <p role="status">Carregando lançamentos…</p> : <>
      <section className="receivables-totals" aria-label="Resumo do a receber">
        <div><span>A receber</span><strong>{currency(view.totals.open)}</strong><small>{view.totals.count} {view.totals.count === 1 ? 'lançamento' : 'lançamentos'}</small></div>
        <div className={view.totals.overdue > 0 ? 'receivable-late' : undefined}><span>Vencido</span><strong>{currency(view.totals.overdue)}</strong><small>{view.totals.overdueCount} {view.totals.overdueCount === 1 ? 'lançamento' : 'lançamentos'}</small></div>
        <div><span>A vencer em {dueSoonDays} dias</span><strong>{currency(view.totals.dueSoon)}</strong><small>inclui o que vence hoje</small></div>
      </section>
      <div className="compact-filters">
        <Search filters={filters} placeholder="Buscar lançamento…" />
        <Field label="Situação" value={range} onChange={value => filters.set('range', value)} options={[{ value: '', label: 'Todas' }, { value: 'overdue', label: 'Vencidos' }, { value: 'soon', label: `A vencer em ${dueSoonDays} dias` }]} />
        <Field label="Origem" value={origin} onChange={value => filters.set('origin', value)} options={[{ value: '', label: 'Todas' }, 'Escola', 'Locações', 'Arena', 'Bar']} />
      </div>
      {groups.length ? <div className="receivable-groups" aria-label="Clientes com valores a receber">{groups.map(({ group, lines }) => <section className="receivable-group" key={group.key} aria-label={`Cliente ${group.name}`}>
        <header>
          <h2>{group.customerId ? <Link to={`/clientes/${group.customerId}`}>{group.name}</Link> : group.name}</h2>
          {!group.registered && <Status warning>Sem cadastro vinculado</Status>}
          <p><strong>{currency(sum(lines))}</strong> em aberto{sum(lines.filter(item => item.overdue)) > 0 && <> · <span className="receivable-late-text">{currency(sum(lines.filter(item => item.overdue)))} vencido</span></>}</p>
        </header>
        <ul>{lines.map(lineRow)}</ul>
      </section>)}</div> : <Empty>{view.totals.count ? 'Nenhum lançamento corresponde aos filtros.' : 'Nada a receber no momento.'}</Empty>}
      {withoutCustomer.length > 0 && <Disclosure title="Sem cliente identificado" count={withoutCustomer.length} open>
        <p className="arena-hint">Lançamentos sem reserva, matrícula ou mensalidade de origem, ou cuja origem não foi encontrada. Confira de quem é a cobrança.</p>
        <ul className="receivable-lines" aria-label="Lançamentos sem cliente">{withoutCustomer.map(lineRow)}</ul>
      </Disclosure>}
      {view.unbilled.length > 0 && <Disclosure title="Reservas com valor e sem lançamento" count={view.unbilled.length}>
        <p className="arena-hint">Reservas já ocorridas, com valor combinado e sem lançamento a receber. Elas não entram nos totais acima até o lançamento ser criado.</p>
        <ul className="receivable-lines" aria-label="Reservas sem lançamento">{view.unbilled.map(item => <li key={item.id}>
          <div>{item.customerId ? <Link to={`/clientes/${item.customerId}`}>{item.customerName || item.name}</Link> : <span>{item.customerName || item.name}</span>}
            <small>{item.name} · {displayDate(item.date)}</small></div>
          <strong>{currency(item.amount)}</strong>
          {canWrite && <Link className="secondary-link" to={`/financeiro/novo?origin=Arena&source=${item.id}&sourceKind=reservations`}>Criar lançamento →</Link>}
        </li>)}</ul>
      </Disclosure>}
      <p className="arena-hint">Valores originais dos lançamentos. Confira o recebimento no detalhe de cada um.</p>
    </>}
  </main>
}
