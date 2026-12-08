import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { canManageStaff } from '../auth/access'
import { useAuth } from '../auth/authContext'
import { investmentApi, partnerTotals } from '../finance/investments'
import { PartnerShares } from '../finance/PartnerShares'

/** Read-only totals per partner. They are all-time figures, whatever the month chosen for the overview. */
export function OwnerInvestmentsSummary() {
  const { user } = useAuth(); const allowed = canManageStaff(user)
  const query = useQuery({ queryKey: ['expenses', 'investments-summary', user?.id], queryFn: ({ signal }) => investmentApi.overview(signal), enabled: allowed, retry: false })
  if (!allowed) return null
  const totals = query.data ? partnerTotals(query.data) : []
  return <section className="owner-section owner-investments" aria-labelledby="owner-investments-heading">
    <div className="owner-section-heading"><div><h2 id="owner-investments-heading">Investimentos dos sócios</h2><p>Total acumulado, em todos os meses.</p></div><Link className="owner-detail-link" to="/financeiro/investimentos">Abrir investimentos <span aria-hidden="true">→</span></Link></div>
    {query.isPending && <p role="status" className="owner-note">Carregando investimentos…</p>}
    {query.isError && <p role="alert" className="owner-note">Não foi possível carregar os investimentos. <button type="button" className="secondary-link" onClick={() => void query.refetch()}>Tentar novamente</button></p>}
    {query.data && !query.isError && (totals.length ? <PartnerShares totals={totals} /> : <p className="owner-note">Nenhum investimento registrado.</p>)}
  </section>
}
