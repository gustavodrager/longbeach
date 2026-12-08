import { useState, type ChangeEvent } from 'react'
import { EditorPanel, useUnsavedChanges } from '../../components/managementUi'
import { displayDate, today } from '../../pages/arenaUi'
import { expenseApi, expenseMoney, type ExpenseRow } from './expenses'
import { parseImport, saveRecord, type ImportRow, type InvestmentOverview } from './investments'

type Checked = ImportRow & { state: 'new' | 'saved' | 'similar' }
async function allExpenses() {
  const rows: ExpenseRow[] = []
  for (let page = 1; ; page++) {
    const result = await expenseApi.list(new URLSearchParams({ filter: 'All', state: 'All', page: String(page), pageSize: '100' }))
    rows.push(...result.items)
    if (result.page * result.pageSize >= result.total || result.page < page) return rows
  }
}
const sum = (rows: ImportRow[]) => rows.reduce((total, row) => total + Math.round(row.amount * 100), 0) / 100

/** Nothing is saved before the review. Records with the same date and value start unchecked. */
export function InvestmentImport({ overview, onClose, onDone }: { overview: InvestmentOverview; onClose: () => void; onDone: (message: string) => void }) {
  const [rows, setRows] = useState<Checked[]>([]); const [selected, setSelected] = useState(new Set<string>())
  const guard = useUnsavedChanges(); const [partnerId, setPartnerId] = useState(''); const [busy, setBusy] = useState(false); const [progress, setProgress] = useState(0); const [error, setError] = useState('')
  const chosen = rows.filter(row => selected.has(row.id)); const saved = rows.filter(row => row.state === 'saved').length
  async function read(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]; if (!file) return
    setBusy(true); setError(''); setRows([]); setSelected(new Set())
    try {
      const parsed = parseImport(await file.text(), today()); const expenses = await allExpenses()
      const fileIds = new Set(parsed.map(row => row.id.toLowerCase())); const other = (row: { id: string }) => !fileIds.has(row.id.toLowerCase())
      const ids = new Set([...overview.investments, ...expenses].map(row => row.id.toLowerCase()))
      const similar = new Set([...overview.investments.filter(row => row.status === 'Active' && other(row)).map(row => `${row.investedDate}:${row.amount}`), ...expenses.filter(row => row.status !== 'Canceled' && other(row)).map(row => `${row.expenseDate}:${row.amount}`)])
      const checked = parsed.map((row): Checked => ({ ...row, state: ids.has(row.id.toLowerCase()) ? 'saved' : similar.has(`${row.date}:${row.amount}`) ? 'similar' : 'new' }))
      setRows(checked); setSelected(new Set(checked.filter(row => row.state === 'new').map(row => row.id)))
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Não foi possível ler o arquivo.') }
    finally { setBusy(false) }
  }
  async function send() {
    if (!partnerId) { setError('Escolha o sócio.'); return }
    setBusy(true); setError(''); setProgress(0); let count = 0
    try {
      for (const row of chosen) { await saveRecord(row.id, row.kind, { description: row.description, category: row.category, amount: row.amount, date: row.date, partnerId, notes: row.notes || undefined }); setProgress(++count) }
      guard.markSaved(); onDone(`${count} lançamentos importados.`)
    } catch (cause) { setError(`${count} de ${chosen.length} lançamentos salvos. ${cause instanceof Error ? cause.message : ''} Tente novamente: os já salvos não serão repetidos.`) }
    finally { setBusy(false) }
  }
  return <EditorPanel title="Importar planilha" onClose={onClose} busy={busy} hasUnsavedChanges={chosen.length > 0} className="expenses-editor finance-clean">
    {error && <p role="alert" className="expenses-error">{error}</p>}
    <label className="operation-field">Arquivo CSV<input type="file" accept=".csv,text/csv" disabled={busy} onChange={event => void read(event)} /></label>
    {rows.length > 0 && <>
      <label className="operation-field">Sócio que pagou<select value={partnerId} disabled={busy} onChange={event => setPartnerId(event.target.value)}><option value="">Escolha o sócio</option>{overview.partners.map(value => <option key={value.id} value={value.id}>{value.name}</option>)}</select></label>
      {!overview.partners.length && <p className="expenses-muted">Cadastre o sócio em Novo lançamento antes de importar.</p>}
      <dl className="expenses-detail-totals"><div><dt>Investimento</dt><dd>{expenseMoney(sum(chosen.filter(row => row.kind === 'investment')))}</dd></div><div><dt>A devolver</dt><dd>{expenseMoney(sum(chosen.filter(row => row.kind === 'refund')))}</dd></div></dl>
      <p className="expenses-muted">{chosen.length} de {rows.length} selecionados.{saved > 0 && ` ${saved} já importados.`} Lançamentos com a mesma data e valor de outro já registrado ficam desmarcados para você conferir.</p>
      <ul className="expenses-history" aria-label="Lançamentos do arquivo">{rows.map(row => <li key={row.id}><label><input type="checkbox" checked={selected.has(row.id)} disabled={busy || row.state === 'saved'} onChange={event => setSelected(current => { const next = new Set(current); event.target.checked ? next.add(row.id) : next.delete(row.id); return next })} /> {row.description}<small className="expenses-muted"> {displayDate(row.date)} · {row.kind === 'investment' ? 'Investimento' : 'A devolver'}{row.state === 'saved' ? ' · Já importado' : row.state === 'similar' ? ' · Pode já estar registrado' : ''}</small></label><strong>{expenseMoney(row.amount)}</strong></li>)}</ul>
      <div className="form-actions"><button type="button" className="primary-button" disabled={busy || !chosen.length} onClick={() => void send()}>{busy ? `Importando ${progress} de ${chosen.length}…` : `Importar ${chosen.length} lançamentos`}</button></div>
    </>}
  </EditorPanel>
}
