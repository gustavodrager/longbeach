import { useQueries } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { apiFetch } from '../../lib/http'
import { quantity, today } from '../../pages/arenaUi'
import { dateTime, money, type TabReport } from '../attendance/api'
import { reportPeriod } from '../attendance/reportPeriod'
import { hasPermission } from '../auth/access'
import { useAuth } from '../auth/authContext'

type ShoppingList = { open: { id: string; urgent: boolean }[] }
type Metric = { key: string; title: string; note: string; period?: boolean }
// "Agora" metrics ignore the period; "Hoje" metrics cover the current day in São Paulo.
const metrics: Metric[] = [
  { key: 'open-tabs', title: 'Comandas abertas', note: 'Agora' },
  { key: 'orders', title: 'Pedidos aguardando a equipe', note: 'Agora' },
  { key: 'pending-payments', title: 'Pix aguardando confirmação', note: 'Agora · ainda não é recebimento' },
  { key: 'cash', title: 'Dinheiro no caixa', note: 'Agora' },
  { key: 'low-stock-bar', title: 'Estoque baixo no Bar', note: 'Agora' },
  { key: 'consumption', title: 'Consumo de hoje', note: 'Confirmado hoje', period: true },
  { key: 'received', title: 'Recebido hoje no Bar', note: 'Confirmado hoje', period: true },
]

const periodOf = (from: string, to: string) => reportPeriod(new URLSearchParams({ de: from, ate: to }))
// Calendar months of the São Paulo date, whatever the month chosen for the rest of the overview.
function monthsOf(day: string) {
  const [year, month] = day.split('-').map(Number)
  const previousEnd = new Date(Date.UTC(year, month - 1, 0)).toISOString().slice(0, 10)
  const name = (date: string) => {
    const label = new Intl.DateTimeFormat('pt-BR', { month: 'long', timeZone: 'UTC' }).format(new Date(`${date}T12:00:00Z`))
    return label.charAt(0).toUpperCase() + label.slice(1)
  }
  return [
    { id: 'month', label: `${name(day)} até hoje`, from: `${day.slice(0, 8)}01`, to: day, refetch: 60_000 },
    { id: 'previous-month', label: name(previousEnd), from: `${previousEnd.slice(0, 8)}01`, to: previousEnd, refetch: 300_000 },
  ]
}

/** The Bar at a glance, first on the owners' overview. Every figure links to the list it was counted from. */
export function OwnerBarSummary() {
  const { user } = useAuth()
  const finance = hasPermission(user, 'bar:finance:read')
  const sales = hasPermission(user, 'bar:sales:read')
  const day = today()
  const period = periodOf(day, day)
  const months = monthsOf(day)
  const reportQuery = (path: string, refetchInterval: number, ...key: string[]) => ({ queryKey: ['bar-runtime', user?.id, path, ...key], enabled: finance, refetchInterval,
    queryFn: async () => {
      const report = await apiFetch<TabReport>(`/api/v1/bar${path}`)
      if (!report || !Number.isFinite(report.value) || !report.updatedAtUtc) throw new Error('Indicador do Bar incompleto.')
      return report
    } })
  const queries = useQueries({ queries: [
    ...metrics.map(metric => reportQuery(`/tabs/reports/${metric.key}?${metric.period ? `${period}&` : ''}pageSize=1`, 30_000)),
    // The extra key keeps these apart from "today": on the 1st both ask for the same period.
    ...months.map(month => reportQuery(`/tabs/reports/consumption?${periodOf(month.from, month.to)}&pageSize=1`, month.refetch, month.id)),
    { queryKey: ['bar-runtime', user?.id, '/shopping-list'], enabled: sales, refetchInterval: 60_000,
      queryFn: async () => {
        const list = await apiFetch<ShoppingList>('/api/v1/bar/shopping-list')
        if (!list || !Array.isArray(list.open)) throw new Error('Lista de compras incompleta.')
        return list
      } },
  ] })
  if (!finance && !sales) return null
  const reports = queries.slice(0, metrics.length) as { data?: TabReport; isError: boolean; isPending: boolean }[]
  const monthly = queries.slice(metrics.length, metrics.length + months.length) as typeof reports
  const shopping = queries[metrics.length + months.length] as { data?: ShoppingList; isError: boolean; isPending: boolean }
  const failed = queries.some(query => query.isError)
  const updated = reports.map(query => query.data?.updatedAtUtc).filter((value): value is string => Boolean(value)).sort().at(-1)
  const urgent = shopping.data?.open.filter(item => item.urgent).length ?? 0
  const value = (query: (typeof reports)[number]) => {
    if (query.isError) return 'Falha ao carregar'
    if (!query.data) return 'Carregando…'
    if (query.data.available === false) return 'Ainda não disponível'
    return query.data.unit === 'money' ? money(query.data.value) : quantity(query.data.value)
  }
  const attention = (metric: Metric, query: (typeof reports)[number]) => Boolean(query.data && query.data.available !== false && query.data.value > 0 && ['orders', 'pending-payments', 'low-stock-bar'].includes(metric.key))
  return <section className="owner-section owner-bar" aria-labelledby="owner-bar-heading">
    <div className="owner-section-heading"><div><h2 id="owner-bar-heading">Bar</h2><p>O que importa agora e o movimento de hoje.</p></div><Link className="owner-detail-link" to="/bar/indicadores">Abrir resumo do Bar <span aria-hidden="true">→</span></Link></div>
    <div className="owner-bar-grid">
      {finance && metrics.map((metric, index) => {
        const className = `owner-bar-tile${attention(metric, reports[index]) ? ' needs-attention' : ''}`
        const to = `/bar/indicadores/${metric.key}${metric.period ? `?de=${day}&ate=${day}` : ''}`
        const content = <><span className="owner-bar-label">{metric.title}</span><strong>{value(reports[index])}</strong><small>{metric.note}</small></>
        if (metric.key !== 'consumption') return <Link key={metric.key} className={className} to={to}>{content}</Link>
        // Three figures, three lists: a link cannot hold other links, so this card is a plain box.
        return <div key={metric.key} className={className}>
          <Link className="owner-bar-main" to={to}>{content}</Link>
          <ul className="owner-bar-months">{months.map((month, position) => <li key={month.id}><Link to={`/bar/indicadores/consumption?de=${month.from}&ate=${month.to}`}><span>{month.label}</span> <b>{value(monthly[position])}</b></Link></li>)}</ul>
        </div>
      })}
      {sales && <Link className={`owner-bar-tile${urgent > 0 ? ' needs-attention' : ''}`} to="/bar/lista-de-compras">
        <span className="owner-bar-label">Lista de compras</span>
        <strong>{shopping.isError ? 'Falha ao carregar' : shopping.data ? `${quantity(shopping.data.open.length)} pendente(s)` : 'Carregando…'}</strong>
        <small>{urgent > 0 ? `${quantity(urgent)} urgente(s)` : 'Compras e serviços'}</small>
      </Link>}
    </div>
    {failed && <p role="alert" className="owner-note">Não foi possível atualizar parte do resumo do Bar. <button type="button" className="secondary-link" onClick={() => void Promise.allSettled(queries.filter(query => query.isError).map(query => query.refetch()))}>Tentar novamente</button></p>}
    {updated && !failed && <p className="owner-note">Atualizado em {dateTime(updated)} · horário de São Paulo.</p>}
  </section>
}
