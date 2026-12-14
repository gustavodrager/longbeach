import { useRef, useState, type FormEvent } from 'react'
import { BarFrame, LoadState } from '../attendance/Core'
import { Feedback, Header } from '../attendance/components'
import { dateTime, operationId } from '../attendance/api'
import { useAuth } from '../auth/authContext'
import { canManageStaff } from '../auth/staffScope'
import { useChecklist, type ChecklistEntry } from './useChecklist'
import './checklist.css'

const dayLabel = (date: string) => new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: '2-digit', month: '2-digit', timeZone: 'UTC' }).format(new Date(`${date}T12:00:00Z`))

export function ChecklistPage() {
  const { user } = useAuth(); const owner = canManageStaff(user)
  const { query, command, check, add, remove } = useChecklist()
  const [title, setTitle] = useState(''); const [removing, setRemoving] = useState<string | null>(null)
  // One id per written item: sending it again after a lost response adds nothing.
  const id = useRef(operationId())
  const items = query.data?.items ?? []; const done = items.filter(item => item.checked).length

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!title.trim()) { command.setError('Escreva o item.'); return }
    if (await add(id.current, title.trim())) { id.current = operationId(); setTitle('') }
  }
  async function confirmRemoval(entry: ChecklistEntry) { if (await remove(entry)) setRemoving(null) }

  return <BarFrame className="lb-checklist">
    <Header title="Checklist" description={query.data ? `Tarefas de ${dayLabel(query.data.date)}. A lista zera todo dia.` : 'Tarefas do dia.'} />
    <Feedback {...command} />
    <LoadState query={query} />
    {query.data && <section className="ux-panel" aria-label="Tarefas de hoje">
      <h2>{items.length ? `${done} de ${items.length} feitos` : 'Nenhum item na lista'}</h2>
      {!items.length && <p>{owner ? 'Adicione abaixo as tarefas que a equipe do bar precisa marcar.' : 'Os donos ainda não cadastraram as tarefas.'}</p>}
      {items.map(item => <div className="lb-checklist-row" key={item.id}>
        <label><input type="checkbox" checked={item.checked} disabled={command.busy} onChange={event => void check(item, event.target.checked)} />
          <span><strong>{item.title}</strong>{item.checked && <small>{item.checkedBy} · {dateTime(item.checkedAtUtc ?? undefined)}</small>}</span></label>
        {owner && (removing === item.id
          ? <span className="ux-actions"><button type="button" className="ux-button secondary" disabled={command.busy} onClick={() => setRemoving(null)}>Cancelar</button><button type="button" className="ux-button primary" disabled={command.busy} onClick={() => void confirmRemoval(item)}>Confirmar remoção</button></span>
          : <button type="button" className="ux-button secondary" disabled={command.busy} aria-label={`Remover ${item.title}`} onClick={() => setRemoving(item.id)}>Remover</button>)}
      </div>)}
    </section>}
    {owner && query.data && <form className="ux-panel lb-checklist-form" onSubmit={event => void submit(event)}>
      <label className="ux-field">Novo item<input maxLength={160} value={title} disabled={command.busy} placeholder="Ex.: varrer a arena" onChange={event => { id.current = operationId(); setTitle(event.target.value) }} /></label>
      <button className="ux-button primary" disabled={command.busy}>Adicionar item</button>
    </form>}
  </BarFrame>
}
