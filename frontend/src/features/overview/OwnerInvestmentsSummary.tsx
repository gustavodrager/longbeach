import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { canManageStaff } from '../auth/access'
import { useAuth } from '../auth/authContext'
import { expenseMoney } from '../finance/expenses'
import { investmentApi, partnerTotals } from '../finance/investments'

/** Read-only totals per partner. They are all-time figures, whatever the month chosen for the overview. */
export function OwnerInvestmentsSummary() {
  const { user } = useAuth(); const allowed = canManageStaff(user)
  const query = useQuery({ queryKey: ['expenses', 'investments-summary', user?.id], queryFn: ({ signal }) => investmentApi.overview(signal), enabled: allowed, retry: false })
  if (!allowed) return null
  const totals = query.data ? partnerTotals(query.data) : []
  const pending = totals.reduce((sum, total) => sum + Math.round(total.pending * 100), 0) / 100
  return <section className="owner-section owner-investments" aria-labelledby="owner-investments-heading">
    <div className="owner-section-heading"><div><h2 id="owner-investments-heading">Investimentos dos sócios</h2><p>Total acumulado, em todos os meses.</p></div><Link className="owner-detail-link" to="/financeiro/investimentos">Abrir investimentos <span aria-hidden="true">→</span></Link></div>
    {query.isPending && <p role="status" className="owner-note">Carregando investimentos…</p>}
    {query.isError && <p role="alert" className="owner-note">Não foi possível carregar os investimentos. <button type="button" className="secondary-link" onClick={() => void query.refetch()}>Tentar novamente</button></p>}
    {query.data && !query.isError && (totals.length ? <div className="owner-bar-grid">
      {totals.map((total, index) => <Link key={`${total.name}-${index}`} className="owner-bar-tile" to={`/financeiro/investimentos?${new URLSearchParams({ socio: total.name })}`}>
        <span className="owner-bar-label">{total.name}</span><strong>{expenseMoney(total.invested)}</strong><small>{total.pending > 0 ? `Investido · ${expenseMoney(total.pending)} a receber da arena` : 'Investido'}</small>
      </Link>)}
      <Link className="owner-bar-tile" to="/financeiro/investimentos?tipo=refund"><span className="owner-bar-label">A arena tem a devolver</span><strong>{expenseMoney(pending)}</strong><small>Compras pagas pelos sócios</small></Link>
    </div> : <p className="owner-note">Nenhum investimento registrado.</p>)}
  </section>
}
