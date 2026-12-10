import { useRef, useState, type FormEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ApiError } from '../../lib/http'
import { displayDate, today, validDate } from '../../pages/arenaUi'
import { money } from '../attendance/api'
import { Empty, Header } from '../attendance/components'
import { BarFrame, LoadState } from '../attendance/Core'
import { receiptApi, receiptMethods, type NewEntryReceipt } from './entryReceipts'
import { deskPageSize, openReceivablesApi, type OpenReceivable } from './openReceivables'
import './desk-receivables.css'

/**
 * A receber da arena, no balcão (ADR-029, D2). O atendente localiza o que está em aberto e registra o recebimento
 * integral. Não há histórico, estorno nem edição: isso fica com o Gestor. A mesma tentativa é reenviada com a mesma
 * chave quando a resposta se perde, para nunca registrar duas vezes.
 */
export function DeskReceivablesPage() {
  const [input, setInput] = useState(''); const [search, setSearch] = useState(''); const [page, setPage] = useState(1)
  const [openId, setOpenId] = useState<string | null>(null); const [done, setDone] = useState('')
  const query = useQuery({ queryKey: ['open-receivables', search, page], queryFn: ({ signal }) => openReceivablesApi.list(search, page, signal), retry: false })
  const items = query.data?.items ?? []; const total = query.data?.total ?? 0

  function submitSearch(event: FormEvent<HTMLFormElement>) { event.preventDefault(); setSearch(input); setPage(1); setOpenId(null); setDone('') }

  return <BarFrame className="lb-desk-receivables"><Header title="A receber da arena" description="Reservas, aulas e mensalidades em aberto. Aqui você só registra o recebimento." />
    <form className="desk-receivables-search" role="search" onSubmit={submitSearch}>
      <label className="ux-search">Buscar por cliente ou descrição<input type="search" value={input} maxLength={80} onChange={event => setInput(event.target.value)} placeholder="Nome ou descrição" /></label>
      <button className="ux-button secondary" type="submit">Buscar</button>
    </form>
    {done && <p className="ux-notice success" role="status">{done}</p>}
    <LoadState query={query} />
    {query.data && !query.isError && (items.length
      ? <ul className="desk-receivables-list" aria-label="Lançamentos em aberto">{items.map(item => <li key={item.id} className="ux-panel desk-receivable">
          <div className="desk-receivable-summary">
            <div>
              <strong>{item.customerName || 'Sem cliente identificado'}</strong>
              <span className="desk-receivable-meta">{item.description}</span>
              <span className={'desk-receivable-meta' + (item.daysLate > 0 ? ' late' : '')}>
                {item.daysLate > 0 ? `${item.daysLate} ${item.daysLate === 1 ? 'dia' : 'dias'} em atraso · venceu em ${displayDate(item.dueDate)}` : `Vence em ${displayDate(item.dueDate)}`}
              </span>
            </div>
            <div className="desk-receivable-action">
              <strong>{money(item.amount)}</strong>
              <button className="ux-button primary" type="button" aria-expanded={openId === item.id} aria-label={`Receber ${money(item.amount)} de ${item.customerName || item.description}`}
                onClick={() => { setOpenId(openId === item.id ? null : item.id); setDone('') }}>{openId === item.id ? 'Fechar' : 'Receber'}</button>
            </div>
          </div>
          {openId === item.id && <ReceiveForm key={item.id} item={item} onRefresh={async () => { setOpenId(null); await query.refetch() }}
            onDone={async () => { setOpenId(null); setDone(`Recebimento de ${money(item.amount)} registrado${item.customerName ? ` para ${item.customerName}` : ''}.`); await query.refetch() }} />}
        </li>)}</ul>
      : <Empty title={search ? 'Nada encontrado' : 'Nada a receber'}><p>{search ? 'Confira o nome ou a descrição e busque de novo.' : 'Não há lançamentos em aberto no momento.'}</p></Empty>)}
    {query.data && total > deskPageSize && <nav className="ux-actions" aria-label="Páginas de lançamentos">
      <button type="button" className="ux-button secondary" disabled={page === 1 || query.isFetching} onClick={() => { setPage(current => current - 1); setOpenId(null) }}>Anterior</button>
      <span>Página {page} de {Math.ceil(total / deskPageSize)}</span>
      <button type="button" className="ux-button secondary" disabled={page * deskPageSize >= total || query.isFetching} onClick={() => { setPage(current => current + 1); setOpenId(null) }}>Próxima</button>
    </nav>}
  </BarFrame>
}

function ReceiveForm({ item, onDone, onRefresh }: { item: OpenReceivable; onDone: () => Promise<void>; onRefresh: () => Promise<void> }) {
  const [date, setDate] = useState(today()); const [method, setMethod] = useState<string>('Dinheiro'); const [notes, setNotes] = useState('')
  const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const [uncertain, setUncertain] = useState(false); const [conflict, setConflict] = useState(false)
  const lock = useRef(false); const attempt = useRef<NewEntryReceipt | null>(null)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (lock.current || conflict) return
    if (!attempt.current) {
      if (!validDate(date) || date > today()) { setError('Informe a data do recebimento, até hoje.'); return }
      attempt.current = { operationId: crypto.randomUUID(), amount: item.amount, receivedDate: date, version: item.version, method, notes: notes.trim() || null }
    }
    const current = attempt.current
    lock.current = true; setBusy(true); setError('')
    try {
      await receiptApi.receive(item.id, current)
      attempt.current = null; setUncertain(false); await onDone()
    } catch (cause) {
      if (cause instanceof ApiError && cause.status >= 400 && cause.status < 500) {
        attempt.current = null; setUncertain(false); setConflict(cause.status === 409); setError(cause.message)
      } else {
        setUncertain(true)
        setError('Não foi possível confirmar o recebimento. Tente de novo para concluir o mesmo registro. Seus dados foram preservados.')
      }
    } finally { lock.current = false; setBusy(false) }
  }

  const locked = busy || attempt.current !== null
  return <form className="desk-receive-form" aria-label="Registrar recebimento" onSubmit={event => void submit(event)}>
    <p className="desk-receivable-meta">Valor a receber: <strong>{money(item.amount)}</strong>. O recebimento é sempre integral.</p>
    <label className="ux-field">Data do recebimento<input type="date" value={date} max={today()} required disabled={locked} onChange={event => setDate(event.target.value)} /></label>
    <label className="ux-field">Forma de recebimento<select value={method} disabled={locked} onChange={event => setMethod(event.target.value)}>{receiptMethods.map(option => <option key={option}>{option}</option>)}</select></label>
    <label className="ux-field">Observações (opcional)<input type="text" value={notes} maxLength={300} disabled={locked} onChange={event => setNotes(event.target.value)} /></label>
    {error && <p className="ux-notice error" role="alert">{error}{conflict && <> <button type="button" className="ux-button secondary" onClick={() => void onRefresh()}>Atualizar lista</button></>}</p>}
    {uncertain && <p className="desk-receivable-meta">A operação será repetida com a mesma chave, sem duplicar o registro.</p>}
    <button className="ux-button primary" type="submit" disabled={busy || conflict}>{busy ? 'Registrando…' : 'Registrar recebimento'}</button>
  </form>
}
