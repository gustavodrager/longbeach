import { money } from '../attendance/api'
import type { PortalBarTab } from './payments'
import './portal-payments.css'

const labels: Record<string, string> = { Requested: 'Aguardando o bar', Accepted: 'Em preparo / separação', Fulfilled: 'Entregue', Rejected: 'Recusado · não cobrado', Reversed: 'Cancelado · não cobrado' }

export function TabItems({ tab }: { tab: PortalBarTab }) {
  return <details className="portal-tab-items"><summary>Itens da comanda</summary>
    {tab.items.length ? <ul>{tab.items.map(item => <li key={item.id}>
      <div><strong>{item.quantity.toLocaleString('pt-BR')} × {item.name}</strong><p>{money(item.unitPrice)} por unidade · {labels[item.state] ?? item.state}</p></div>
      <span><span>{money(item.total)}</span>{item.state === 'Requested' && <small> Ainda fora do total</small>}</span>
    </li>)}</ul> : <p>Nenhum item registrado nesta comanda.</p>}
    {tab.discount > 0 && <p>Desconto aplicado: {money(tab.discount)}</p>}
    <p>O total considera os itens aceitos e entregues, descontando os ajustes. Pedidos aguardando o bar, recusados ou cancelados não são cobrados.</p>
  </details>
}
