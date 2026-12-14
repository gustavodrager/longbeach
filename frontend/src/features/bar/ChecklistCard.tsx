import { Link } from 'react-router-dom'
import { useChecklist } from './useChecklist'
import './checklist.css'

/** The day's pending tasks on the first Bar screen. It stays out of the way when there is no list. */
export function ChecklistCard() {
  const { query, command, check } = useChecklist()
  const items = query.data?.items ?? []
  if (!items.length) return null
  const pending = items.filter(item => !item.checked)
  return <section className="ux-panel lb-checklist-card" aria-label="Checklist de hoje">
    <div className="lb-checklist-head">
      <h2>Checklist de hoje</h2>
      <Link to="/bar/checklist">{items.length - pending.length} de {items.length} feitos · Abrir</Link>
    </div>
    {command.error && <p className="ux-notice error" role="alert">{command.error}</p>}
    {pending.length ? pending.map(item => <div className="lb-checklist-row" key={item.id}>
      <label><input type="checkbox" checked={false} disabled={command.busy} onChange={() => void check(item, true)} /><span>{item.title}</span></label>
    </div>) : <p>Tudo feito hoje.</p>}
  </section>
}
