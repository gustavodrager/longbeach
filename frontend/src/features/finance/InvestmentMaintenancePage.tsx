import { useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { FormattedInput } from '../../components/FormattedInput'
import { Disclosure, EditorPanel, useContextSearchParams, useUnsavedChanges } from '../../components/managementUi'
import { displayDate, Heading, NoAccess, today, validDate } from '../../pages/arenaUi'
import { canManageStaff } from '../auth/access'
import { useAuth } from '../auth/authContext'
import { expenseApi, expenseMoney, expenseMoneyInput, parseExpenseMoney, type ExpensePartner } from './expenses'
import { investmentApi, investmentCategories, type RecordHistory } from './investments'
import { applies, apply, editable, entries, situationLabel, type BatchAction, type Entry } from './maintenance'
import './expenses.css'
import './finance-clean.css'

const money = (rows: Entry[]) => expenseMoney(rows.reduce((total, row) => total + Math.round(row.amount * 100), 0) / 100)
const message = (cause: unknown) => cause instanceof Error ? cause.message : 'Não foi possível confirmar. Tente novamente.'
const categoryName = (value: string) => value === 'General' ? 'Outras despesas' : value
const batchLabel: Record<BatchAction, string> = { toInvestment: 'Passar para investimento', toRefund: 'Passar para a devolver', cancel: 'Cancelar lançamentos' }

export function InvestmentMaintenancePage() {
  const { user } = useAuth(); const allowed = canManageStaff(user)
  const actor = `${user?.id}:${[...(user?.roles ?? []), ...(user?.permissions ?? [])].sort().join(',')}`
  const [params, setParams] = useContextSearchParams(); const client = useQueryClient()
  const [selected, setSelected] = useState(new Set<string>()); const [batch, setBatch] = useState<{ action: BatchAction; rows: Entry[]; skipped: number } | null>(null); const [notice, setNotice] = useState('')
  const query = useQuery({ queryKey: ['expenses', 'investments', actor], queryFn: ({ signal }) => investmentApi.overview(signal), enabled: allowed, retry: false })
  const partner = params.get('socio') ?? ''; const type = params.get('tipo') ?? ''; const situation = params.get('situacao') ?? ''; const search = params.get('busca') ?? ''
  const all = query.data ? entries(query.data) : []
  const term = search.trim().toLocaleLowerCase('pt-BR')
  const shown = all.filter(row => (!partner || row.partner === partner) && (!type || row.kind === type)
    && (situation === 'todos' || (situation === 'cancelados' ? row.situation === 'canceled' : situation === 'devolvidos' ? row.situation === 'returned' : row.situation !== 'canceled' && row.situation !== 'returned'))
    && (!term || `${row.description} ${row.partner} ${categoryName(row.category)}`.toLocaleLowerCase('pt-BR').includes(term)))
  const chosen = shown.filter(row => selected.has(row.id))
  const record = params.get('registro'); const open = all.find(row => row.id === record)

  function navigate(changes: Record<string, string | null>, replace = true) {
    const next = new URLSearchParams(params)
    for (const [key, value] of Object.entries(changes)) value ? next.set(key, value) : next.delete(key)
    setParams(next, { replace, preventScrollReset: true })
  }
  function done(text: string) {
    void client.invalidateQueries({ queryKey: ['expenses'] }); void client.invalidateQueries({ queryKey: ['current-financial-position'] })
    setNotice(text); setSelected(new Set()); setBatch(null); navigate({ registro: null })
  }
  if (!allowed) return <NoAccess />
  const toggle = (id: string, on: boolean) => setSelected(current => { const next = new Set(current); on ? next.add(id) : next.delete(id); return next })
  return <main className="operation-page arena-page finance-clean expenses-page maintenance-page">
    <Heading title="Manutenção dos investimentos" description="Corrigir, mudar o tipo ou cancelar os registros dos sócios." action={<Link className="secondary-link" to="/financeiro/investimentos">Voltar aos investimentos</Link>} />
    {notice && <p className="arena-message" role="status">{notice}</p>}
    {query.isPending && <p role="status">Carregando registros…</p>}
    {query.isError && <p className="expenses-error" role="alert">Não foi possível carregar os registros. <button type="button" className="expenses-retry" onClick={() => void query.refetch()}>Tentar novamente</button></p>}
    {query.data && <>
      <div className="expenses-toolbar maintenance-filters">
        <input type="search" aria-label="Buscar registro" className="expenses-search" placeholder="Buscar descrição, sócio ou categoria" value={search} onChange={event => navigate({ busca: event.target.value || null })} />
        <select aria-label="Filtrar por sócio" className="expenses-filter" value={partner} onChange={event => navigate({ socio: event.target.value || null })}><option value="">Todos os sócios</option>{query.data.partners.map(value => <option key={value.id} value={value.name}>{value.name}</option>)}</select>
        <select aria-label="Filtrar por tipo" className="expenses-filter" value={type} onChange={event => navigate({ tipo: event.target.value || null })}><option value="">Todos os tipos</option><option value="investment">Investimento</option><option value="refund">A devolver</option></select>
        <select aria-label="Filtrar por situação" className="expenses-filter" value={situation} onChange={event => navigate({ situacao: event.target.value || null })}><option value="">Ativos</option><option value="devolvidos">Devolvidos</option><option value="cancelados">Cancelados</option><option value="todos">Todos</option></select>
      </div>
      <p className="expenses-muted" role="status">{shown.length} {shown.length === 1 ? 'registro' : 'registros'} · {money(shown)}</p>
      {chosen.length > 0 && <div className="maintenance-batch" role="group" aria-label="Ações para os selecionados">
        <strong>{chosen.length} {chosen.length === 1 ? 'selecionado' : 'selecionados'} · {money(chosen)}</strong>
        {(['toInvestment', 'toRefund', 'cancel'] as const).map(action => { const rows = chosen.filter(applies[action]); return <button key={action} type="button" className="investments-import" disabled={!rows.length} onClick={() => { setNotice(''); setBatch({ action, rows, skipped: chosen.length - rows.length }) }}>{batchLabel[action]} ({rows.length})</button> })}
      </div>}
      <div className="expenses-table maintenance-table"><table aria-label="Registros dos sócios"><thead><tr>
        <th scope="col"><input type="checkbox" aria-label="Selecionar todos os registros mostrados" checked={shown.length > 0 && chosen.length === shown.length} onChange={event => setSelected(new Set(event.target.checked ? shown.map(row => row.id) : []))} /></th>
        <th scope="col">Lançamento</th><th scope="col">Valor</th><th scope="col">Situação</th></tr></thead>
        <tbody>{shown.map(row => <tr key={row.id}>
          <td><input type="checkbox" aria-label={`Selecionar ${row.description}`} checked={selected.has(row.id)} onChange={event => toggle(row.id, event.target.checked)} /></td>
          <td><button type="button" className="expenses-record" onClick={() => { setNotice(''); navigate({ registro: row.id }, false) }}><strong>{row.description}</strong><small>{[displayDate(row.date), row.partner, categoryName(row.category), row.purchaseId && 'Compra do Bar'].filter(Boolean).join(' · ')}</small></button></td>
          <td className="expenses-amount">{expenseMoney(row.amount)}</td>
          <td className="expenses-deadline"><strong>{situationLabel[row.situation]}</strong></td>
        </tr>)}</tbody></table>{!shown.length && <p className="expenses-empty">Nenhum registro encontrado.</p>}</div>
    </>}
    {batch && <Batch {...batch} onClose={() => setBatch(null)} onDone={done} onStopped={() => void client.invalidateQueries({ queryKey: ['expenses'] })} />}
    {open && query.data && <Editor key={`${open.id}:${open.version}`} row={open} partners={query.data.partners} onClose={() => navigate({ registro: null })} onDone={done} />}
  </main>
}

function Batch({ action, rows, skipped, onClose, onDone, onStopped }: { action: BatchAction; rows: Entry[]; skipped: number; onClose: () => void; onDone: (text: string) => void; onStopped: () => void }) {
  const guard = useUnsavedChanges(); const [reason, setReason] = useState(''); const [busy, setBusy] = useState(false); const [count, setCount] = useState(0); const [error, setError] = useState('')
  async function run(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (busy || (action === 'cancel' && !reason.trim())) return
    setBusy(true); setError(''); let saved = 0
    try {
      // Every operation answers the same way when repeated, so trying again is safe.
      for (const row of rows) { await apply(action, row, reason.trim()); setCount(++saved) }
      guard.markSaved(); onDone(`${saved} ${saved === 1 ? 'lançamento atualizado' : 'lançamentos atualizados'}.`)
    } catch (cause) { setError(`${saved} de ${rows.length} concluídos. ${message(cause)}`); setBusy(false); onStopped() }
  }
  return <EditorPanel title={batchLabel[action]} onClose={onClose} busy={busy} className="expenses-editor finance-clean">
    <p>{rows.length} {rows.length === 1 ? 'lançamento' : 'lançamentos'} · {money(rows)}</p>
    {skipped > 0 && <p className="expenses-muted">{skipped} dos selecionados ficam como estão porque esta ação não se aplica a eles.</p>}
    <p className="expenses-muted">{action === 'toInvestment' ? 'A arena deixa de dever estes valores e eles passam a somar no investimento do sócio.' : action === 'toRefund' ? 'Estes valores saem do investimento e passam a ser devidos pela arena ao sócio.' : 'Os lançamentos saem dos totais e continuam no histórico. O cancelamento não pode ser desfeito.'}</p>
    <form className="operation-form" onSubmit={run}>
      {error && <p role="alert" className="expenses-error">{error}</p>}
      {action === 'cancel' && <label className="operation-field">Motivo do cancelamento<input required maxLength={500} value={reason} disabled={busy} onChange={event => setReason(event.target.value)} /></label>}
      <div className="form-actions"><button type="submit" className="primary-button" disabled={busy}>{busy ? `Salvando ${count} de ${rows.length}…` : 'Confirmar'}</button></div>
    </form>
  </EditorPanel>
}

function Editor({ row, partners, onClose, onDone }: { row: Entry; partners: ExpensePartner[]; onClose: () => void; onDone: (text: string) => void }) {
  // The notes of a reimbursement come with its detail; saving before reading them would erase them.
  const detail = useQuery({ queryKey: ['expenses', 'detail', row.id], queryFn: ({ signal }) => expenseApi.detail(row.id, signal), enabled: row.kind === 'refund', retry: false, staleTime: 0, gcTime: 0 })
  const notes = row.kind === 'investment' ? row.notes : detail.data?.notes ?? null
  const reason = row.kind === 'investment' ? row.reason : detail.data?.cancellationReason ?? null
  return <EditorPanel title={editable(row) ? 'Editar lançamento' : 'Detalhes do lançamento'} onClose={onClose} className="expenses-editor finance-clean">
    {row.kind === 'refund' && detail.isPending && <p role="status">Carregando lançamento…</p>}
    {row.kind === 'refund' && detail.isError && <p role="alert" className="expenses-error">Não foi possível abrir o lançamento. <button type="button" className="expenses-retry" onClick={() => void detail.refetch()}>Tentar novamente</button></p>}
    {(row.kind === 'investment' || detail.data) && <Fields row={row} notes={notes} reason={reason} partners={partners} onDone={onDone} />}
  </EditorPanel>
}

function Fields({ row, notes: savedNotes, reason: savedReason, partners, onDone }: { row: Entry; notes: string | null; reason: string | null; partners: ExpensePartner[]; onDone: (text: string) => void }) {
  const guard = useUnsavedChanges(); const lock = useRef(false); const day = today()
  const [description, setDescription] = useState(row.description); const [amount, setAmount] = useState(expenseMoneyInput(row.amount)); const [date, setDate] = useState(row.date)
  const [partnerId, setPartnerId] = useState(row.partnerId); const [category, setCategory] = useState(row.category); const [notes, setNotes] = useState(savedNotes ?? '')
  const [reason, setReason] = useState(''); const [busy, setBusy] = useState(false); const [error, setError] = useState('')
  const can = editable(row); const fromBar = Boolean(row.purchaseId)
  const changed = description !== row.description || parseExpenseMoney(amount) !== row.amount || date !== row.date || partnerId !== row.partnerId || category !== row.category || notes !== (savedNotes ?? '')
  const categories: string[] = [...investmentCategories]; if (!categories.includes(row.category)) categories.unshift(row.category)

  async function run(task: () => Promise<unknown>, text: string) {
    if (lock.current) return
    lock.current = true; setBusy(true); setError('')
    try { await task(); guard.markSaved(); onDone(text) }
    catch (cause) { setError(message(cause)); lock.current = false; setBusy(false) }
  }
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const value = parseExpenseMoney(amount)
    if (!description.trim()) { setError('Informe a descrição.'); return }
    if (value === null) { setError('Informe um valor maior que zero, com até duas casas decimais.'); return }
    if (!validDate(date) || date > day) { setError('Informe a data, até hoje.'); return }
    const body = { version: row.version, description: description.trim(), amount: value, date, partnerId, category, notes: notes.trim() || null }
    void run(() => row.kind === 'investment' ? investmentApi.update(row.id, body) : investmentApi.updateReimbursement(row.id, body), 'Alterações salvas.')
  }
  const target: BatchAction = row.kind === 'investment' ? 'toRefund' : 'toInvestment'
  return <>
    {!can && <p className="expenses-muted">{row.situation === 'canceled' ? `Lançamento cancelado.${savedReason ? ` Motivo: ${savedReason}` : ''}` : 'Já houve devolução, por isso este lançamento não pode ser alterado.'}</p>}
    {can && fromBar && <p className="expenses-muted">Descrição, valor e data vêm da compra do Bar. Para desfazer, corrija o pagamento na própria compra.</p>}
    {error && <p role="alert" className="expenses-error">{error}</p>}
    <form className="operation-form" onSubmit={save}>
      <fieldset disabled={busy || !can}><div className="field-grid">
        <label className="operation-field operation-field-wide">Descrição<input required maxLength={240} value={description} disabled={fromBar} onChange={event => setDescription(event.target.value)} /></label>
        <label className="operation-field">Valor (R$)<FormattedInput format="money" required value={amount} disabled={fromBar} onValueChange={setAmount} /></label>
        <label className="operation-field">Data<input type="date" required max={day} value={date} disabled={fromBar} onChange={event => setDate(event.target.value)} /></label>
        <label className="operation-field">Sócio<select required value={partnerId} onChange={event => setPartnerId(event.target.value)}>{partners.map(value => <option key={value.id} value={value.id}>{value.name}</option>)}</select></label>
        <label className="operation-field">Categoria<select value={category} onChange={event => setCategory(event.target.value)}>{categories.map(value => <option key={value} value={value}>{categoryName(value)}</option>)}</select></label>
        <label className="operation-field operation-field-wide">Observação<textarea maxLength={2000} rows={3} value={notes} onChange={event => setNotes(event.target.value)} /></label>
      </div></fieldset>
      {can && <div className="form-actions"><button className="primary-button" type="submit" disabled={busy || !changed}>{busy ? 'Salvando…' : 'Salvar alterações'}</button></div>}
    </form>
    {applies[target](row) && <Disclosure title={batchLabel[target]}>
      <p className="expenses-muted">{changed ? 'Salve as alterações antes de mudar o tipo.' : target === 'toInvestment' ? 'A arena deixa de dever este valor e ele passa a somar no investimento.' : 'O valor sai do investimento e passa a ser devido pela arena.'}</p>
      <button type="button" className="expenses-link" disabled={busy || changed} onClick={() => void run(() => apply(target, row, ''), target === 'toInvestment' ? 'Passou para investimento.' : 'Passou para valor a devolver.')}>Confirmar mudança</button>
    </Disclosure>}
    {applies.cancel(row) && <Disclosure title="Cancelar este lançamento">
      <p className="expenses-muted">Sai dos totais e continua no histórico. O cancelamento não pode ser desfeito.</p>
      <label className="operation-field">Motivo<input maxLength={500} value={reason} disabled={busy} onChange={event => setReason(event.target.value)} /></label>
      <button type="button" className="expenses-link" disabled={busy || !reason.trim()} onClick={() => void run(() => apply('cancel', row, reason.trim()), 'Lançamento cancelado.')}>Confirmar cancelamento</button>
    </Disclosure>}
    <Disclosure title="Histórico" lazy><History id={row.id} /></Disclosure>
  </>
}

const actionLabel: Record<string, string> = {
  PartnerInvestmentCreated: 'Investimento registrado', PartnerInvestmentUpdated: 'Investimento alterado', PartnerInvestmentCanceled: 'Investimento cancelado',
  PartnerInvestmentConverted: 'Passou de valor a devolver para investimento', PartnerInvestmentReturned: 'Passou para valor a devolver',
  ExpenseCreated: 'Lançamento registrado', ExpenseUpdated: 'Lançamento alterado', ExpenseCanceled: 'Lançamento cancelado',
  ExpenseCreatedFromInvestment: 'Criado a partir de um investimento', ExpensePaymentRecorded: 'Devolução registrada',
}
const fieldLabel: Record<string, string> = { description: 'descrição', amount: 'valor', date: 'data', partner: 'sócio', category: 'categoria', notes: 'observação' }
const shownValue = (field: string, value: string) => field === 'amount' ? expenseMoney(Number(value)) : field === 'date' ? displayDate(value) : field === 'category' ? categoryName(value) : value
const when = (value: string) => new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' }).format(new Date(value))
const describe = (change: RecordHistory['changes'][number]) => change.before === null && change.after === null ? `${fieldLabel[change.field] ?? change.field} alterada` : `${fieldLabel[change.field] ?? change.field}: ${shownValue(change.field, change.before ?? '')} → ${shownValue(change.field, change.after ?? '')}`

function History({ id }: { id: string }) {
  const query = useQuery({ queryKey: ['expenses', 'history', id], queryFn: ({ signal }) => investmentApi.history(id, signal), retry: false, staleTime: 0 })
  if (query.isPending) return <p role="status">Carregando histórico…</p>
  if (query.isError) return <p role="alert" className="expenses-error">Não foi possível carregar o histórico.</p>
  if (!query.data.length) return <p className="expenses-muted">Sem alterações registradas.</p>
  return <ul className="expenses-history" aria-label="Histórico do lançamento">{query.data.map((entry, index) => <li key={`${entry.at}-${index}`}><span>{actionLabel[entry.action] ?? 'Alteração'}<small className="expenses-muted"> {when(entry.at)} · {entry.actor}</small>{entry.changes.map(change => <small key={change.field} className="expenses-muted maintenance-change">{describe(change)}</small>)}</span></li>)}</ul>
}
