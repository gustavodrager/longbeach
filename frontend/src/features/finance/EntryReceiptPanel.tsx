import { useRef, useState, type FormEvent } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ApiError } from '../../lib/http'
import { Field, currency, displayDate, today, validDate } from '../../pages/arenaUi'
import { activeReceipt, receiptApi, receiptMethods, type EntryReceiptHistory, type NewEntryReceipt, type NewEntryReversal } from './entryReceipts'
import './entry-receipts.css'

type Entry = { id: string; amount: number; direction: string }

/**
 * Registro manual do recebimento de um lançamento Receber (ADR-029, T1). O recebimento é sempre integral;
 * desfazer é um estorno com motivo, que fica no histórico. A mesma tentativa é reenviada com a mesma chave
 * quando a resposta se perde, para nunca registrar duas vezes.
 */
export function EntryReceiptPanel({ entry, canWrite, onChanged }: { entry: Entry; canWrite: boolean; onChanged: () => Promise<void> | void }) {
  const client = useQueryClient(); const key = ['entry-receipts', entry.id]
  const query = useQuery({ queryKey: key, queryFn: ({ signal }) => receiptApi.history(entry.id, signal), retry: false, enabled: entry.direction === 'Receber' })
  const [date, setDate] = useState(today()); const [method, setMethod] = useState<string>('Dinheiro'); const [notes, setNotes] = useState('')
  const [reason, setReason] = useState(''); const [busy, setBusy] = useState(false)
  const [error, setError] = useState(''); const [uncertain, setUncertain] = useState(false); const [conflict, setConflict] = useState(false)
  const lock = useRef(false); const receiptAttempt = useRef<NewEntryReceipt | null>(null); const reversalAttempt = useRef<NewEntryReversal | null>(null)
  if (entry.direction !== 'Receber') return null
  const history = query.data; const active = history ? activeReceipt(history) : undefined

  async function run(action: () => Promise<EntryReceiptHistory>, clear: () => void) {
    lock.current = true; setBusy(true); setError('')
    try {
      const result = await action()
      clear(); setUncertain(false); setConflict(false); setReason(''); setNotes('')
      client.setQueryData(key, result); await onChanged()
    } catch (cause) {
      if (cause instanceof ApiError && cause.status >= 400 && cause.status < 500) {
        clear(); setUncertain(false); setConflict(cause.status === 409); setError(cause.message)
      } else {
        setUncertain(true)
        setError('Não foi possível confirmar a operação. Tente novamente para concluir o mesmo registro. Seus dados foram preservados.')
      }
    } finally { lock.current = false; setBusy(false) }
  }
  async function refresh() {
    setConflict(false); setError(''); receiptAttempt.current = null; reversalAttempt.current = null
    await query.refetch(); await onChanged()
  }
  async function receive(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (lock.current || !history || conflict) return
    if (!receiptAttempt.current) {
      if (!validDate(date) || date > today()) { setError('Informe a data do recebimento, até hoje.'); return }
      receiptAttempt.current = { operationId: crypto.randomUUID(), amount: history.amount, receivedDate: date, version: history.version, method, notes: notes.trim() || null }
    }
    const attempt = receiptAttempt.current
    await run(() => receiptApi.receive(entry.id, attempt), () => { receiptAttempt.current = null })
  }
  async function reverse(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (lock.current || !history || !active || conflict) return
    if (!reversalAttempt.current) {
      if (!reason.trim()) { setError('Informe o motivo do estorno.'); return }
      reversalAttempt.current = { operationId: crypto.randomUUID(), version: history.version, reason: reason.trim() }
    }
    const attempt = reversalAttempt.current
    await run(() => receiptApi.reverse(entry.id, active.id, attempt), () => { reversalAttempt.current = null })
  }

  return <section className="entry-receipts" aria-label="Recebimento">
    <h3>Recebimento</h3>
    {query.isPending && <p role="status">Carregando recebimentos…</p>}
    {query.isError && <p role="alert" className="entry-receipts-error">Não foi possível carregar os recebimentos. <button type="button" className="secondary-link" onClick={() => void query.refetch()}>Tentar novamente</button></p>}
    {history && <>
      {canWrite && history.status === 'Pendente' && <form className="entry-receipts-form" onSubmit={event => void receive(event)}>
        <p className="arena-hint">Valor a receber: <strong>{currency(history.amount)}</strong>. O recebimento é sempre integral.</p>
        <Field label="Data do recebimento" type="date" value={date} onChange={setDate} max={today()} required disabled={busy || !!receiptAttempt.current} />
        <Field label="Forma de recebimento" value={method} onChange={setMethod} options={[...receiptMethods]} disabled={busy || !!receiptAttempt.current} />
        <Field label="Observações (opcional)" value={notes} onChange={value => setNotes(value.slice(0, 300))} disabled={busy || !!receiptAttempt.current} />
        <button className="primary-link" type="submit" disabled={busy || conflict}>{busy ? 'Registrando…' : 'Registrar recebimento'}</button>
      </form>}
      {canWrite && active && <form className="entry-receipts-form" onSubmit={event => void reverse(event)}>
        <p className="arena-hint">Recebido em {displayDate(active.receivedDate)} · {active.method}. Para corrigir, estorne e registre de novo.</p>
        <Field label="Motivo do estorno" value={reason} onChange={value => setReason(value.slice(0, 500))} required disabled={busy || !!reversalAttempt.current} />
        <button className="secondary-link" type="submit" disabled={busy || conflict}>{busy ? 'Estornando…' : 'Estornar recebimento'}</button>
      </form>}
      {error && <p role="alert" className="entry-receipts-error">{error}{conflict && <> <button type="button" className="secondary-link" onClick={() => void refresh()}>Atualizar dados</button></>}</p>}
      {uncertain && <p className="arena-hint">A operação será repetida com a mesma chave, sem duplicar o registro.</p>}
      {history.items.length ? <ul className="entry-receipts-history" aria-label="Histórico de recebimentos">{history.items.map(item => <li key={item.id}>
        <span>{item.type === 'Receipt' ? 'Recebimento' : 'Estorno'} · {displayDate(item.receivedDate)} · {item.method} · {currency(item.amount)}{item.type === 'Receipt' && item.reversed ? ' · estornado' : ''}</span>
        {(item.notes || item.reason) && <small>{item.reason ?? item.notes}</small>}
      </li>)}</ul> : <p className="arena-hint">Nenhum recebimento registrado.</p>}
    </>}
  </section>
}
