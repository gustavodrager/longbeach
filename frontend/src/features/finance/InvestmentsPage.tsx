import { FormattedInput } from '../../components/FormattedInput'
import { useRef, useState, type FormEvent } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { EditorPanel, useContextSearchParams, useUnsavedChanges } from '../../components/managementUi'
import { ApiError } from '../../lib/http'
import { displayDate, Heading, NoAccess, today, validDate } from '../../pages/arenaUi'
import { useAuth } from '../auth/authContext'
import { hasPermission } from '../auth/access'
import { ExpenseDetailPanel } from './ExpenseDetail'
import { expenseApi, expenseMoney, parseExpenseMoney, type ExpenseDetail, type ExpenseOptions, type ExpenseRow, type NewExpense } from './expenses'
import './expenses.css'
import './finance-clean.css'

export const investmentCategories = ['Material', 'Suplementos', 'Outros'] as const

// Investimentos dos sócios: compras pagas com dinheiro próprio de um sócio (despesa "paga pelo sócio").
// Devolver o valor ao sócio é registrar o reembolso no detalhe do lançamento.
async function allInvestments(signal?: AbortSignal) {
  const items: ExpenseRow[] = []
  for (let page = 1; ; page++) {
    const result = await expenseApi.list(new URLSearchParams({ filter: 'Partners', state: 'All', page: String(page), pageSize: '100' }), signal)
    items.push(...result.items)
    if (result.page * result.pageSize >= result.total || result.page < page) return items
  }
}

export type PartnerTotals = { name: string; invested: number; returned: number; pending: number }
export function partnerTotals(rows: ExpenseRow[]): PartnerTotals[] {
  const totals = new Map<string, PartnerTotals>()
  for (const row of rows) {
    if (row.status === 'Canceled') continue
    const name = row.partnerName || 'Sócio'
    const current = totals.get(name) ?? { name, invested: 0, returned: 0, pending: 0 }
    current.invested += row.amount; current.returned += row.paidAmount; current.pending += row.remainingAmount
    totals.set(name, current)
  }
  return [...totals.values()].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
}
const situation = (row: ExpenseRow) => row.status === 'Canceled' ? 'Cancelado' : row.remainingAmount === 0 ? 'Devolvido' : row.paidAmount > 0 ? 'Devolvido em parte' : 'A devolver'

export function InvestmentsPage() {
  const { user } = useAuth(); const allowed = hasPermission(user, 'finance:read'); const writable = hasPermission(user, 'finance:write')
  const actor = `${user?.id}:${[...(user?.roles ?? []), ...(user?.permissions ?? [])].sort().join(',')}`
  const [params, setParams] = useContextSearchParams(); const client = useQueryClient(); const [notice, setNotice] = useState('')
  const creating = params.get('acao') === 'novo'; const detailId = params.get('acao') === 'ver' ? params.get('registro') : null
  const partner = params.get('socio') ?? ''
  const query = useQuery({ queryKey: ['expenses', 'investments', actor], queryFn: ({ signal }) => allInvestments(signal), enabled: allowed, retry: false })
  const options = useQuery({ queryKey: ['expenses', 'options', actor], queryFn: ({ signal }) => expenseApi.options(signal), enabled: allowed && writable && creating, retry: false })
  const rows = query.data ?? []
  const totals = partnerTotals(rows)
  const shown = [...rows].filter(row => !partner || (row.partnerName || 'Sócio') === partner).sort((a, b) => b.expenseDate.localeCompare(a.expenseDate) || a.id.localeCompare(b.id))

  function navigate(changes: Record<string, string | null>, replace = false) {
    const next = new URLSearchParams(params)
    for (const [key, value] of Object.entries(changes)) value ? next.set(key, value) : next.delete(key)
    setParams(next, { replace, preventScrollReset: true })
  }
  const close = () => navigate({ acao: null, registro: null }, true)
  function saved(detail: ExpenseDetail, refund = false) {
    client.setQueryData(['expenses', 'detail', actor, detail.expense.id], detail)
    void client.invalidateQueries({ queryKey: ['expenses'] }); void client.invalidateQueries({ queryKey: ['current-financial-position'] })
    setNotice(detail.expense.status === 'Canceled' ? 'Investimento cancelado.' : refund ? 'Devolução registrada.' : 'Investimento registrado.')
    if (refund) close(); else navigate({ acao: null, registro: null }, true)
  }
  if (!allowed) return <NoAccess />
  return <main className="operation-page arena-page finance-clean expenses-page investments-page">
    <Heading title="Investimentos" description="Compras da LongBeach pagas com dinheiro de um sócio." action={writable && <button className="primary-button" type="button" onClick={() => { setNotice(''); navigate({ acao: 'novo', registro: null }) }}>Novo investimento</button>} />
    {notice && <p className="arena-message" role="status">{notice}</p>}
    {query.isPending && <p role="status">Carregando investimentos…</p>}
    {query.isError && <p className="expenses-error" role="alert">Não foi possível carregar os investimentos. <button type="button" className="expenses-retry" onClick={() => void query.refetch()}>Tentar novamente</button></p>}
    {query.data && <>
      <section className="expenses-summary" aria-label="Total por sócio">{totals.length ? totals.map(total => <article key={total.name}>
        <span>{total.name}</span><strong>{expenseMoney(total.invested)}</strong><small>{total.pending > 0 ? `${expenseMoney(total.pending)} a devolver` : 'Nada a devolver'}</small>
      </article>) : <article><span>Total investido</span><strong>{expenseMoney(0)}</strong><small>Nenhum investimento registrado</small></article>}</section>
      {totals.length > 1 && <div className="expenses-toolbar"><select aria-label="Filtrar por sócio" className="expenses-filter" value={partner} onChange={event => navigate({ socio: event.target.value || null }, true)}><option value="">Todos os sócios</option>{totals.map(total => <option key={total.name} value={total.name}>{total.name}</option>)}</select></div>}
      <div className="expenses-table"><table aria-label="Investimentos dos sócios"><thead><tr><th scope="col">Investimento</th><th scope="col">Valor</th><th scope="col">Situação</th><th scope="col">Ação</th></tr></thead><tbody>{shown.map(row => {
        const open = row.status !== 'Canceled' && row.remainingAmount > 0
        return <tr key={row.id}>
          <td><button type="button" className="expenses-record" onClick={() => navigate({ acao: 'ver', registro: row.id })}><strong>{row.description}</strong><small>{[displayDate(row.expenseDate), row.partnerName || 'Sócio', row.category].filter(Boolean).join(' · ')}</small></button></td>
          <td className="expenses-amount">{expenseMoney(row.amount)}</td>
          <td className="expenses-deadline"><strong>{situation(row)}</strong>{row.status === 'Partial' && <small>Falta {expenseMoney(row.remainingAmount)}</small>}</td>
          <td className="expenses-row-action-cell"><button className="expenses-row-action" type="button" aria-label={`${open && writable ? 'Marcar devolvido' : 'Ver'} ${row.description}`} onClick={() => navigate({ acao: 'ver', registro: row.id })}>{open && writable ? 'Marcar devolvido' : 'Ver'}</button></td>
        </tr>
      })}</tbody></table>{!shown.length && <p className="expenses-empty">Nenhum investimento registrado.</p>}</div>
    </>}
    {creating && writable && options.isPending && <p role="status">Carregando sócios…</p>}
    {creating && writable && options.isError && <p className="expenses-error" role="alert">Não foi possível carregar os sócios. <button type="button" className="expenses-retry" onClick={() => void options.refetch()}>Tentar novamente</button></p>}
    {creating && writable && options.data && <InvestmentForm options={options.data} onClose={close} onSaved={detail => saved(detail)} />}
    {detailId && <ExpenseDetailPanel id={detailId} actor={actor} canWrite={writable} onClose={close} onPaid={detail => saved(detail, true)} />}
  </main>
}

export function InvestmentForm({ options, onClose, onSaved }: { options: ExpenseOptions; onClose: () => void; onSaved: (detail: ExpenseDetail) => void }) {
  const client = useQueryClient(); const guard = useUnsavedChanges(); const day = today()
  const draftId = useRef(crypto.randomUUID()); const partnerDraftId = useRef(crypto.randomUUID()); const lock = useRef(false); const attempt = useRef<NewExpense | null>(null)
  const [description, setDescription] = useState(''); const [category, setCategory] = useState<string>(investmentCategories[0])
  const [amount, setAmount] = useState(''); const [expenseDate, setExpenseDate] = useState(day); const [partnerId, setPartnerId] = useState('')
  const [partners, setPartners] = useState(options.partners); const [partnerName, setPartnerName] = useState(''); const [addingPartner, setAddingPartner] = useState(!options.partners.length)
  const [dirty, setDirty] = useState(false); const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const [uncertain, setUncertain] = useState(false)

  async function addPartner() {
    if (lock.current || !partnerName.trim()) return
    lock.current = true; setBusy(true); setError('')
    try {
      const created = await expenseApi.partner({ id: partnerDraftId.current, name: partnerName.trim() })
      setPartners(current => [...current.filter(value => value.id !== created.id), created]); setPartnerId(created.id)
      setAddingPartner(false); setPartnerName(''); partnerDraftId.current = crypto.randomUUID()
      void client.invalidateQueries({ queryKey: ['expenses', 'options'] })
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Não foi possível cadastrar o sócio.') }
    finally { lock.current = false; setBusy(false) }
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (lock.current) return
    const value = parseExpenseMoney(amount)
    if (!description.trim()) { setError('Informe o que foi comprado.'); return }
    if (value === null) { setError('Informe um valor maior que zero, com até duas casas decimais.'); return }
    if (!validDate(expenseDate) || expenseDate > day) { setError('Informe a data da compra, até hoje.'); return }
    if (!partnerId) { setError('Escolha o sócio que pagou.'); return }
    const body: NewExpense = attempt.current ?? {
      description: description.trim(), kind: 'Expense', category, beneficiary: '', amount: value, paidBy: 'Partner', partnerId,
      dueDate: null, expenseDate, origin: 'Arena', allocationScope: 'Unclassified', businessUnitId: null,
    }
    attempt.current = body; lock.current = true; setBusy(true); setError('')
    try {
      const saved = await expenseApi.create(draftId.current, body)
      guard.markSaved(); setDirty(false); onSaved(saved)
    } catch (cause) {
      if (cause instanceof ApiError && cause.status >= 400 && cause.status < 500) { attempt.current = null; setUncertain(false); setError(cause.message) }
      else { setUncertain(true); setError('Não foi possível confirmar o investimento. Tente novamente para consultar ou concluir o mesmo registro. Seus dados foram preservados.') }
    } finally { lock.current = false; setBusy(false) }
  }
  return <EditorPanel title="Novo investimento" onClose={onClose} busy={busy} hasUnsavedChanges={dirty} className="expenses-editor finance-clean">
    <form className="operation-form" onSubmit={submit} onChange={() => setDirty(true)}>
      {error && <p role="alert" className="expenses-error">{error}</p>}
      <fieldset disabled={busy || uncertain}><div className="field-grid">
        <label className="operation-field operation-field-wide">O que foi comprado<input required maxLength={200} value={description} onChange={event => setDescription(event.target.value)} placeholder="Ex.: bolas de beach tennis" autoFocus /></label>
        <label className="operation-field">Categoria<select value={category} onChange={event => setCategory(event.target.value)}>{investmentCategories.map(value => <option key={value} value={value}>{value}</option>)}</select></label>
        <label className="operation-field">Valor (R$)<FormattedInput format="money" required value={amount} onValueChange={setAmount} placeholder="R$ 0,00" /></label>
        <label className="operation-field">Data da compra<input type="date" required max={day} value={expenseDate} onChange={event => setExpenseDate(event.target.value)} /></label>
        <label className="operation-field">Quem pagou<select required value={partnerId} onChange={event => setPartnerId(event.target.value)}><option value="">Escolha o sócio</option>{partners.map(value => <option key={value.id} value={value.id}>{value.name}</option>)}</select></label>
        <div className="operation-field-wide">
          {!addingPartner && <button type="button" className="expenses-link" onClick={() => setAddingPartner(true)}>+ Cadastrar sócio</button>}
          {addingPartner && <div className="expenses-inline"><label className="operation-field">Nome do sócio<input value={partnerName} maxLength={160} onChange={event => setPartnerName(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); void addPartner() } }} /></label><button type="button" disabled={!partnerName.trim()} onClick={() => void addPartner()}>Cadastrar e selecionar</button></div>}
        </div>
      </div></fieldset>
      <div className="form-actions"><button className="primary-button" type="submit" disabled={busy}>{busy ? 'Salvando…' : uncertain ? 'Tentar confirmar novamente' : 'Salvar investimento'}</button><button className="secondary-link" type="button" disabled={busy} onClick={onClose}>Cancelar</button></div>
    </form>
  </EditorPanel>
}
