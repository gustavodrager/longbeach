import { Link } from 'react-router-dom'
import { expenseMoney } from './expenses'
import type { PartnerTotals } from './investments'
import './partner-shares.css'

const sum = (totals: PartnerTotals[], key: 'invested' | 'pending') => totals.reduce((total, row) => total + Math.round(row[key] * 100), 0) / 100
const page = '/financeiro/investimentos'

/** Total invested, what the arena owes and each partner's part of the invested total. */
export function PartnerShares({ totals }: { totals: PartnerTotals[] }) {
  const invested = sum(totals, 'invested')
  const ranked = [...totals].sort((a, b) => b.invested - a.invested || a.name.localeCompare(b.name, 'pt-BR'))
  return <div className="partner-shares">
    <div className="partner-overall">
      <div className="partner-invested"><span>Total investido pelos sócios</span><strong>{expenseMoney(invested)}</strong></div>
      <Link className="partner-refund" to={`${page}?tipo=refund`}><span>A arena tem a devolver</span><strong>{expenseMoney(sum(totals, 'pending'))}</strong><small>Compras pagas pelos sócios</small></Link>
    </div>
    <ul>{ranked.map((total, index) => {
      const share = invested > 0 ? total.invested / invested * 100 : 0
      return <li key={`${total.name}-${index}`}><Link to={`${page}?${new URLSearchParams({ socio: total.name })}`}>
        <span className="partner-name">{total.name}</span><strong>{expenseMoney(total.invested)}</strong>
        <span className="partner-bar" aria-hidden="true"><span style={{ width: `${share}%` }} /></span>
        <small>{share.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}% do total investido</small>
        <small>{total.pending > 0 ? `${expenseMoney(total.pending)} a devolver` : 'Nada a devolver'}{total.returned > 0 && ` · ${expenseMoney(total.returned)} já devolvido`}</small>
      </Link></li>
    })}</ul>
  </div>
}
