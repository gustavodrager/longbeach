import { useRef, useState, type ChangeEvent } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { EditorPanel, useUnsavedChanges } from '../../components/managementUi'
import { hasPermission, isManagement } from '../auth/access'
import { useAuth } from '../auth/authContext'
import { importLeads, type LeadResult, type LeadRow, type LeadState } from './api'
import { leadsHeader, parseLeads } from './leadsFile'

const stateLabel: Record<LeadState, string> = { New: 'Novo contato', SamePhone: 'Já é cliente', AlreadyImported: 'Já importado' }

/** Pending contacts that are not customers yet. The review comes first; nothing is saved before the confirmation. */
export function CustomerLeadsImport() {
  const { user } = useAuth()
  if (!isManagement(user) || !hasPermission(user, 'customers:write')) return null
  return <LeadsImport />
}

function LeadsImport() {
  const client = useQueryClient(); const guard = useUnsavedChanges(); const operation = useRef(crypto.randomUUID())
  const [open, setOpen] = useState(false); const [origin, setOrigin] = useState(''); const [rows, setRows] = useState<LeadRow[]>([])
  const [review, setReview] = useState<LeadResult | null>(null); const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const [done, setDone] = useState<LeadResult | null>(null)
  const reset = () => { setRows([]); setReview(null); setError(''); operation.current = crypto.randomUUID() }
  async function read(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]; if (!file) return
    reset(); setBusy(true)
    try {
      const parsed = parseLeads(await file.text()); setRows(parsed)
      if (origin.trim()) setReview(await importLeads({ operationId: operation.current, preview: true, origin: origin.trim(), rows: parsed }))
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Não foi possível ler o arquivo.') }
    finally { setBusy(false) }
  }
  async function conferir() {
    if (!origin.trim() || !rows.length) { setError('Informe a origem e escolha o arquivo.'); return }
    setBusy(true); setError('')
    try { setReview(await importLeads({ operationId: operation.current, preview: true, origin: origin.trim(), rows })) }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Não foi possível conferir.') }
    finally { setBusy(false) }
  }
  async function send() {
    if (!review || busy) return
    setBusy(true); setError('')
    try {
      const result = await importLeads({ operationId: operation.current, preview: false, origin: origin.trim(), rows })
      void client.invalidateQueries({ queryKey: ['customers'] }); guard.markSaved(); setDone(result); setOpen(false); reset()
    } catch (cause) { setError(`${cause instanceof Error ? cause.message : 'Não foi possível importar.'} Tente de novo: o mesmo arquivo não repete contatos.`) }
    finally { setBusy(false) }
  }
  return <>
    <button type="button" className="secondary-link" onClick={() => { setDone(null); setOpen(true) }}>Importar contatos pendentes</button>
    {done && <p role="status" className="customer-merge-review">{done.new} {done.new === 1 ? 'contato importado' : 'contatos importados'} como pendentes. {done.samePhone > 0 && `${done.samePhone} já eram clientes. `}{done.alreadyImported > 0 && `${done.alreadyImported} já tinham sido importados.`}</p>}
    {open && <EditorPanel title="Importar contatos pendentes" busy={busy} hasUnsavedChanges={rows.length > 0} onClose={() => { setOpen(false); reset() }}>
      <p className="expenses-muted">Contatos que ainda não são clientes entram como "Pendente", sem vínculo com aulas, comandas ou vendas. Telefone e e-mail são opcionais.</p>
      {error && <p role="alert" className="expenses-error">{error}</p>}
      <label className="operation-field">Origem dos contatos<input maxLength={20} value={origin} disabled={busy} placeholder="Ex.: Portal AD7" onChange={event => { setOrigin(event.target.value); setReview(null) }} /></label>
      <label className="operation-field">Arquivo CSV ({leadsHeader.join(';')})<input type="file" accept=".csv,text/csv" disabled={busy} onChange={event => void read(event)} /></label>
      {rows.length > 0 && !review && <button type="button" className="secondary-link" disabled={busy || !origin.trim()} onClick={() => void conferir()}>Conferir {rows.length} contatos</button>}
      {review && <>
        <dl className="expenses-detail-totals"><div><dt>Novos</dt><dd>{review.new}</dd></div><div><dt>Já são clientes</dt><dd>{review.samePhone}</dd></div><div><dt>Já importados</dt><dd>{review.alreadyImported}</dd></div></dl>
        <ul className="expenses-history" aria-label="Contatos do arquivo">{review.rows.map(row => <li key={row.reference}><span>{row.name}<small className="expenses-muted"> {row.reference} · {stateLabel[row.state]}{row.customerName ? ` (${row.customerName})` : ''}</small></span></li>)}</ul>
        <div className="form-actions"><button type="button" className="primary-button" disabled={busy || review.new === 0} onClick={() => void send()}>{busy ? 'Importando…' : `Importar ${review.new} contatos como pendentes`}</button></div>
      </>}
    </EditorPanel>}
  </>
}
