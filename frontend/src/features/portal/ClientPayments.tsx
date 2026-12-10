import { Link } from 'react-router-dom'
import { money } from '../attendance/api'
import { usePortal } from './api'
import { HelpContact } from './ClientLayout'
import { QueryState } from './QueryState'
import { civilDate, competenceLabel, paymentGuidance, sumCents, type PortalCharge } from './payments'
import './portal-service-clean.css'
import './portal-payments.css'

const situation = (charge: PortalCharge) => charge.status === 'Pago' ? `Pago em ${civilDate(charge.paidDate)}`
  : charge.status === 'Cancelado' ? 'Cancelado'
    : `${charge.overdue ? 'Venceu em' : 'Vence em'} ${civilDate(charge.dueDate)}`

function ChargeList({ label, charges }: { label: string; charges: PortalCharge[] }) {
  return <ul className="portal-charges" aria-label={label}>{charges.map(charge => <li key={charge.id}>
    <div>
      <strong>{charge.description}</strong>
      <span>{[charge.source, charge.competence && competenceLabel(charge.competence)].filter(Boolean).join(' · ')}</span>
      <span className={charge.overdue ? 'portal-charge-overdue' : undefined}>{situation(charge)}</span>
    </div>
    <b>{money(charge.amount)}</b>
  </li>)}</ul>
}

/** O que o cliente deve e o que já pagou (ADR-029, T2). Só consulta: o pagamento é feito com a equipe. */
export function PortalPayments() {
  const query = usePortal<PortalCharge[]>('charges')
  const charges = query.isError ? undefined : query.data
  const open = charges?.filter(charge => charge.status === 'Pendente') ?? []
  const history = charges?.filter(charge => charge.status !== 'Pendente') ?? []
  return <div className="portal-service-clean portal-payments-page">
    <header className="portal-title"><h1>Pagamentos</h1></header>
    <QueryState query={query} />
    {charges && <>
      <section className="portal-card" aria-labelledby="charges-open">
        <h2 id="charges-open">A pagar</h2>
        {open.length ? <>
          <p className="portal-charges-total">Em aberto: <strong>{money(sumCents(open.map(charge => charge.amount)))}</strong></p>
          <ChargeList label="Cobranças em aberto" charges={open} />
          <p>{paymentGuidance}</p>
        </> : <p>Nenhuma cobrança em aberto no seu cadastro. Se esperava ver alguma, peça à equipe para conferir seus vínculos.</p>}
      </section>
      {history.length > 0 && <section className="portal-card" aria-labelledby="charges-history">
        <h2 id="charges-history">Histórico</h2>
        <ChargeList label="Histórico de cobranças" charges={history} />
      </section>}
    </>}
    <section className="portal-card"><h2>Comanda do bar</h2><Link to="/minha-area/bar">Ver comanda</Link></section>
    <HelpContact />
  </div>
}
