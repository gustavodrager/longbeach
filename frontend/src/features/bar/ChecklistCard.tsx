import { Link } from 'react-router-dom'
import { useChecklist } from './useChecklist'
import { useState } from 'react'
import './checklist.css'

// Closing the list lasts until the next day; storage may be blocked, and then the card simply stays open.
const storageKey = 'lb-checklist-closed'
const closedOn = () => { try { return localStorage.getItem(storageKey) } catch { return null } }

/** The day's pending tasks on the first Bar screen. It stays out of the way when there is no list. */
export function ChecklistCard() {
  const { query, command, check } = useChecklist()
  const [closed, setClosed] = useState(closedOn)
  const items = query.data?.items ?? []
  if (!items.length) return null
  const pending = items.filter(item => !item.checked)
  const open = closed !== query.data?.date
  function toggle() {
    const next = open ? query.data?.date ?? null : null
    setClosed(next)
    try { if (next) localStorage.setItem(storageKey, next); else localStorage.removeItem(storageKey) } catch { /* kept only in this screen */ }
  }
  return <section className="ux-panel lb-checklist-card" aria-label="Checklist de hoje">
    <div className="lb-checklist-head">
      <h2>Checklist de hoje</h2>
      <Link to="/bar/checklist">{items.length - pending.length} de {items.length} feitos · Abrir</Link>
    </div>
    {command.error && <p className="ux-notice error" role="alert">{command.error}</p>}
    {!pending.length ? <p>Tudo feito hoje.</p> : <>
      <button type="button" className="lb-checklist-toggle" aria-expanded={open} onClick={toggle}>{open ? 'Recolher tarefas' : `Mostrar ${pending.length === 1 ? 'a tarefa que falta' : `as ${pending.length} tarefas que faltam`}`}</button>
      {open && pending.map(item => <div className="lb-checklist-row" key={item.id}>
        <label><input type="checkbox" checked={false} disabled={command.busy} onChange={() => void check(item, true)} /><span>{item.title}</span></label>
      </div>)}
    </>}
  </section>
}
