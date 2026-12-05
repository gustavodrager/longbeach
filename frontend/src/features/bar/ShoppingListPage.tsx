import { useRef, useState, type FormEvent } from 'react'
import { BarFrame, LoadState } from '../attendance/Core'
import { Feedback, Header } from '../attendance/components'
import { dateTime, operationId, postBar, useBarCommand, useBarData } from '../attendance/api'
import './shopping-list.css'

type Kind = 'Purchase' | 'Service'
type Item = { id: string; kind: Kind; description: string; details?: string | null; urgent: boolean; state: string; createdBy: string; createdAtUtc: string; resolvedBy?: string | null; resolvedAtUtc?: string | null }
type ShoppingList = { open: Item[]; done: Item[] }
const kinds: [Kind, string][] = [['Purchase', 'Comprar'], ['Service', 'Serviço']]
const kindLabel = (kind: Kind) => kind === 'Service' ? 'Serviço' : 'Compra'

export function ShoppingListPage() {
  const query = useBarData<ShoppingList>('/shopping-list')
  const command = useBarCommand()
  const [kind, setKind] = useState<Kind>('Purchase'); const [description, setDescription] = useState(''); const [details, setDetails] = useState(''); const [urgent, setUrgent] = useState(false)
  // One id per written entry: sending it again after a lost response adds nothing.
  const id = useRef(operationId())
  const input = useRef<HTMLInputElement>(null)
  function changed<T>(set: (value: T) => void) { return (value: T) => { id.current = operationId(); set(value) } }

  async function add(event: FormEvent) {
    event.preventDefault()
    if (!description.trim()) { command.setError('Escreva o que precisa comprar ou fazer.'); return }
    const result = await command.run(() => postBar<ShoppingList>('/shopping-list', { id: id.current, kind, description: description.trim(), details: details.trim() || null, urgent }))
    if (!result.ok) return
    id.current = operationId(); setDescription(''); setDetails(''); setUrgent(false); command.setMessage('Adicionado à lista.')
    input.current?.focus()
  }
  async function change(item: Item, action: 'done' | 'remove' | 'reopen', message: string) {
    if (action === 'remove' && !window.confirm(`Remover "${item.description}" da lista?`)) return
    const result = await command.run(() => postBar<ShoppingList>(`/shopping-list/${item.id}/${action}`, {}))
    if (result.ok) command.setMessage(message)
    else void query.refetch()
  }
  const open = query.data?.open ?? []; const done = query.data?.done ?? []
  const text = (item: Item) => <div>
    <strong>{item.description}</strong>
    <span className="lb-shopping-tags"><span>{kindLabel(item.kind)}</span>{item.urgent && item.state === 'Open' && <span className="is-urgent">Urgente</span>}</span>
    {item.details && <p>{item.details}</p>}
    <small>{item.state === 'Open' ? `${item.createdBy} · ${dateTime(item.createdAtUtc)}` : `${item.kind === 'Service' ? 'Feito' : 'Comprado'} por ${item.resolvedBy} · ${dateTime(item.resolvedAtUtc ?? undefined)}`}</small>
  </div>

  return <BarFrame className="lb-shopping">
    <Header title="Lista de compras" description="Anote o que precisa comprar ou o serviço que precisa ser feito." />
    <form className="ux-panel lb-shopping-form" onSubmit={event => void add(event)}>
      <div className="ux-actions" role="group" aria-label="Tipo">{kinds.map(([value, label]) => <button type="button" key={value} className={`ux-button ${kind === value ? 'primary' : 'secondary'}`} aria-pressed={kind === value} disabled={command.busy} onClick={() => changed(setKind)(value)}>{label}</button>)}</div>
      <label className="ux-field">O que precisa?<input ref={input} required maxLength={160} value={description} disabled={command.busy} placeholder={kind === 'Service' ? 'Ex.: consertar a torneira da pia' : 'Ex.: copos descartáveis'} onChange={event => changed(setDescription)(event.target.value)} /></label>
      <label className="ux-field">Quantidade ou detalhes (opcional)<input maxLength={500} value={details} disabled={command.busy} placeholder={kind === 'Service' ? 'Ex.: está pingando' : 'Ex.: 2 pacotes'} onChange={event => changed(setDetails)(event.target.value)} /></label>
      <label className="lb-shopping-urgent"><input type="checkbox" checked={urgent} disabled={command.busy} onChange={event => changed(setUrgent)(event.target.checked)} />Urgente</label>
      <button className="ux-button primary" disabled={command.busy}>Adicionar à lista</button>
    </form>
    <Feedback {...command} />
    <LoadState query={query} />
    {query.data && <>
      <section className="ux-panel" aria-label="Pendentes">
        <h2>Pendentes ({open.length})</h2>
        {!open.length && <p>Nada pendente.</p>}
        {open.map(item => <article className="lb-shopping-row" key={item.id} aria-label={item.description}>{text(item)}
          <div className="ux-actions">
            <button type="button" className="ux-button primary" disabled={command.busy} onClick={() => void change(item, 'done', 'Marcado como concluído.')}>{item.kind === 'Service' ? 'Feito' : 'Comprado'}</button>
            <button type="button" className="ux-button secondary" disabled={command.busy} onClick={() => void change(item, 'remove', 'Removido da lista.')}>Remover</button>
          </div>
        </article>)}
      </section>
      {done.length > 0 && <details className="ux-panel lb-shopping-done"><summary>Concluídos recentes ({done.length})</summary>
        {done.map(item => <article className="lb-shopping-row" key={item.id} aria-label={item.description}>{text(item)}
          <div className="ux-actions"><button type="button" className="ux-button secondary" disabled={command.busy} onClick={() => void change(item, 'reopen', 'Voltou para os pendentes.')}>Reabrir</button></div>
        </article>)}
      </details>}
    </>}
  </BarFrame>
}
