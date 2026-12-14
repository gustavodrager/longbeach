import { Link } from 'react-router-dom'
import { BarFrame, LoadState } from '../attendance/Core'
import { Header } from '../attendance/components'
import { useBarData } from '../attendance/api'
import { useChecklist } from './useChecklist'
import './team-summary.css'

export type TeamSummary = {
  openTabs: number; openedToday: number; itemsToAccept: number; itemsToDeliver: number
  lowStock: number | null; stock: { productId: string; name: string; detail: string }[]
  shoppingOpen: number; shoppingUrgent: number; cashOpen: boolean
}

/** The shift at a glance for the Bar team. Quantities only; money stays in the owners' summary. */
export function TeamSummaryPage() {
  const query = useBarData<TeamSummary>('/team-summary')
  const checklist = useChecklist()
  const data = query.data
  const tasks = checklist.query.data?.items ?? []; const done = tasks.filter(task => task.checked).length
  const tile = (title: string, value: string | number, note: string, to: string, attention = false) =>
    <Link className={`lb-team-tile${attention ? ' needs-attention' : ''}`} to={to}><span>{title}</span><strong>{value}</strong><small>{note}</small></Link>

  return <BarFrame className="lb-team-summary">
    <Header title="Resumo" description="Como está o bar agora." />
    <LoadState query={query} />
    {data && <>
      <div className="lb-team-grid">
        {tile('Comandas abertas', data.openTabs, `${data.openedToday} ${data.openedToday === 1 ? 'aberta' : 'abertas'} hoje`, '/atendimento/comandas')}
        {tile('Para entregar', data.itemsToDeliver, data.itemsToAccept ? `${data.itemsToAccept} esperando aceite` : 'Nada esperando aceite', '/atendimento/pedidos', data.itemsToDeliver + data.itemsToAccept > 0)}
        {tasks.length > 0 && tile('Checklist de hoje', `${done} de ${tasks.length}`, done === tasks.length ? 'Tudo feito' : `Faltam ${tasks.length - done}`, '/bar/checklist', done < tasks.length)}
        {tile('Lista de compras', data.shoppingOpen, data.shoppingUrgent ? `${data.shoppingUrgent} ${data.shoppingUrgent === 1 ? 'urgente' : 'urgentes'}` : 'Nada urgente', '/bar/lista-de-compras', data.shoppingUrgent > 0)}
        {tile('Caixa', data.cashOpen ? 'Aberto' : 'Fechado', data.cashOpen ? 'Pronto para receber' : 'Abra antes de receber', '/bar/caixa', !data.cashOpen)}
      </div>
      <section className="ux-panel" aria-label="Estoque para repor">
        <h2>{data.lowStock === null ? 'Estoque para repor' : `Estoque para repor (${data.lowStock})`}</h2>
        {data.lowStock === null ? <p>Não foi possível conferir o estoque do Bar.</p>
          : !data.stock.length ? <p>Nenhum produto no mínimo ou abaixo.</p>
          : <ul className="lb-team-stock">{data.stock.map(row => <li key={row.productId}><strong>{row.name}</strong><small>{row.detail.replace(/^(-?\d+)\.0+(?= )/, '$1').replace('.', ',')}</small></li>)}</ul>}
      </section>
    </>}
  </BarFrame>
}
