import { FormattedInput } from '../../components/FormattedInput'
import { useRef, useState, type FormEvent } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { Disclosure, EditorPanel, useContextSearchParams, useUnsavedChanges } from '../../components/managementUi'
import { ApiError } from '../../lib/http'
import { displayDate, Heading, NoAccess, today, validDate } from '../../pages/arenaUi'
import { useAuth } from '../auth/authContext'
import { canManageStaff } from '../auth/access'
import { ExpenseDetailPanel } from './ExpenseDetail'
import { expenseApi, expenseMoney, parseExpenseMoney, type ExpenseDetail, type ExpensePartner, type ExpenseRow } from './expenses'
import { investmentApi, investmentCategories, partnerTotals, saveRecord, type Investment, type InvestmentFormValues as FormValues, type InvestmentKind as Kind } from './investments'
import { InvestmentImport } from './InvestmentImport'
import { PartnerShares } from './PartnerShares'
import './expenses.css'
import './finance-clean.css'

const situation = (row: ExpenseRow) => row.status === 'Canceled' ? 'Cancelado' : row.remainingAmount === 0 ? 'Devolvido' : row.paidAmount > 0 ? 'Devolvido em parte' : 'A devolver'
type Line = { id: string; kind: Kind; description: string; date: string; partner: string; category: string; amount: number; situation: string; missing: number; open: boolean }

export function InvestmentsPage() {
  const { user } = useAuth(); const allowed = canManageStaff(user)
  const actor = `${user?.id}:${[...(user?.roles ?? []), ...(user?.permissions ?? [])].sort().join(',')}`
  const [params, setParams] = useContextSearchParams(); const client = useQueryClient(); const [notice, setNotice] = useState('')
  const action = params.get('acao'); const record = params.get('registro'); const partner = params.get('socio') ?? ''; const type = params.get('tipo') ?? ''
  const query = useQuery({ queryKey: ['expenses', 'investments', actor], queryFn: ({ signal }) => investmentApi.overview(signal), enabled: allowed, retry: false })
  const data = query.data; const totals = data ? partnerTotals(data) : []
  const lines: Line[] = data ? [
    ...data.investments.map(row => ({ id: row.id, kind: 'investment' as const, description: row.description, date: row.investedDate, partner: row.partnerName, category: row.category, amount: row.amount, situation: row.status === 'Canceled' ? 'Cancelado' : 'Investimento', missing: 0, open: false })),
    ...data.reimbursements.map(row => ({ id: row.id, kind: 'refund' as const, description: row.description, date: row.expenseDate, partner: row.partnerName || 'Sócio', category: row.category, amount: row.amount, situation: situation(row), missing: row.status === 'Partial' ? row.remainingAmount : 0, open: row.status !== 'Canceled' && row.remainingAmount > 0 })),
  ] : []
  const shown = lines.filter(row => (!partner || row.partner === partner) && (!type || row.kind === type)).sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id))
  const investment = action === 'ver' ? data?.investments.find(row => row.id === record) : undefined

  function navigate(changes: Record<string, string | null>, replace = false) {
    const next = new URLSearchParams(params)
    for (const [key, value] of Object.entries(changes)) value ? next.set(key, value) : next.delete(key)
    setParams(next, { replace, preventScrollReset: true })
  }
  const close = () => navigate({ acao: null, registro: null }, true)
  function done(message: string) {
    void client.invalidateQueries({ queryKey: ['expenses'] }); void client.invalidateQueries({ queryKey: ['current-financial-position'] })
    setNotice(message); close()
  }
  if (!allowed) return <NoAccess />
  return <main className="operation-page arena-page finance-clean expenses-page investments-page">
    <Heading title="Investimentos" description="Quanto cada sócio investiu e o que a arena tem a devolver." action={<button className="primary-button" type="button" onClick={() => { setNotice(''); navigate({ acao: 'novo', registro: null }) }}>Novo lançamento</button>} />
    {notice && <p className="arena-message" role="status">{notice}</p>}
    {query.isPending && <p role="status">Carregando investimentos…</p>}
    {query.isError && <p className="expenses-error" role="alert">Não foi possível carregar os investimentos. <button type="button" className="expenses-retry" onClick={() => void query.refetch()}>Tentar novamente</button></p>}
    {data && <>
      <section className="investments-summary" aria-label="Total por sócio">{totals.length ? <PartnerShares totals={totals} />
        : <div className="expenses-summary"><article><span>Total investido</span><strong>{expenseMoney(0)}</strong><small>Nenhum investimento registrado</small></article></div>}</section>
      <div className="expenses-toolbar">
        {totals.length > 1 && <select aria-label="Filtrar por sócio" className="expenses-filter" value={partner} onChange={event => navigate({ socio: event.target.value || null }, true)}><option value="">Todos os sócios</option>{totals.map(total => <option key={total.name} value={total.name}>{total.name}</option>)}</select>}
        <select aria-label="Filtrar por tipo" className="expenses-filter" value={type} onChange={event => navigate({ tipo: event.target.value || null }, true)}><option value="">Todos os tipos</option><option value="investment">Investimento</option><option value="refund">A devolver e devolvidos</option></select>
        <button type="button" className="investments-import" onClick={() => { setNotice(''); navigate({ acao: 'importar', registro: null }) }}>Importar planilha</button>
        <Link className="investments-import investments-maintenance" to="/financeiro/investimentos/manutencao">Manutenção</Link>
      </div>
      <div className="expenses-table"><table aria-label="Investimentos dos sócios"><thead><tr><th scope="col">Lançamento</th><th scope="col">Valor</th><th scope="col">Situação</th><th scope="col">Ação</th></tr></thead><tbody>{shown.map(row => <tr key={row.id}>
        <td><button type="button" className="expenses-record" onClick={() => navigate({ acao: 'ver', registro: row.id })}><strong>{row.description}</strong><small>{[displayDate(row.date), row.partner, row.category].filter(Boolean).join(' · ')}</small></button></td>
        <td className="expenses-amount">{expenseMoney(row.amount)}</td>
        <td className="expenses-deadline"><strong>{row.situation}</strong>{row.missing > 0 && <small>Falta {expenseMoney(row.missing)}</small>}</td>
        <td className="expenses-row-action-cell"><button className="expenses-row-action" type="button" aria-label={`${row.open ? 'Marcar devolvido' : 'Ver'} ${row.description}`} onClick={() => navigate({ acao: 'ver', registro: row.id })}>{row.open ? 'Marcar devolvido' : 'Ver'}</button></td>
      </tr>)}</tbody></table>{!shown.length && <p className="expenses-empty">Nenhum lançamento encontrado.</p>}</div>
    </>}
    {action === 'novo' && data && <InvestmentForm partners={data.partners} onClose={close} onSaved={kind => done(kind === 'investment' ? 'Investimento registrado.' : 'Valor a devolver registrado.')} />}
    {action === 'importar' && data && <InvestmentImport overview={data} onClose={close} onDone={done} />}
    {investment && <InvestmentDetail key={investment.id} row={investment} onClose={close} onCanceled={() => done('Investimento cancelado.')} />}
    {action === 'ver' && record && data?.reimbursements.some(row => row.id === record) && <ExpenseDetailPanel id={record} actor={actor} canWrite onClose={close} onPaid={() => done('Devolução registrada.')}
      footer={detail => <ConvertExpense detail={detail} onDone={() => done('O valor passou para investimento e saiu do que a arena deve.')} />} />}
  </main>
}

function ConvertExpense({ detail, onDone }: { detail: ExpenseDetail; onDone: () => void }) {
  const guard = useUnsavedChanges(); const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const row = detail.expense
  if (row.status !== 'Pending' || row.paidAmount > 0 || row.purchaseId) return null
  async function convert() {
    setBusy(true); setError('')
    try { await investmentApi.fromExpense(row.id, row.version); guard.markSaved(); onDone() }
    catch (cause) { setError(cause instanceof ApiError ? cause.message : 'Não foi possível confirmar. Tente novamente.'); setBusy(false) }
  }
  return <Disclosure title="Este valor é investimento?"><p className="expenses-muted">A arena deixa de dever {expenseMoney(row.amount)} e o valor passa a somar no que {row.partnerName || 'o sócio'} investiu.</p>
    {error && <p role="alert" className="expenses-error">{error}</p>}<button type="button" className="expenses-link" disabled={busy} onClick={() => void convert()}>{busy ? 'Passando…' : 'Passar para investimento'}</button></Disclosure>
}

function InvestmentDetail({ row, onClose, onCanceled }: { row: Investment; onClose: () => void; onCanceled: () => void }) {
  const guard = useUnsavedChanges(); const [reason, setReason] = useState(''); const [busy, setBusy] = useState(false); const [error, setError] = useState('')
  async function cancel(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (busy || !reason.trim()) return
    setBusy(true); setError('')
    try { await investmentApi.cancel(row.id, { version: row.version, reason: reason.trim() }); guard.markSaved(); onCanceled() }
    catch (cause) { setError(cause instanceof ApiError ? cause.message : 'Não foi possível confirmar. Tente novamente.'); setBusy(false) }
  }
  return <EditorPanel title="Detalhes do investimento" onClose={onClose} busy={busy} className="expenses-editor finance-clean">
    <h3 className="expenses-detail-title">{row.description}</h3><p className="expenses-muted">{[displayDate(row.investedDate), row.partnerName, row.category].join(' · ')}</p>
    <dl className="expenses-detail-totals"><div><dt>Valor investido</dt><dd>{expenseMoney(row.amount)}</dd></div></dl>
    {row.notes && <p className="expenses-document">{row.notes}</p>}
    {row.status === 'Canceled' ? <p role="status" className="expenses-muted">Investimento cancelado. Motivo: {row.cancellationReason}</p> : <Disclosure title="Corrigir lançamento"><p className="expenses-muted">Para corrigir, cancele com o motivo e registre novamente.</p><form onSubmit={cancel}>
      {error && <p role="alert" className="expenses-error">{error}</p>}
      <label className="operation-field">Motivo do cancelamento<input required maxLength={500} value={reason} disabled={busy} onChange={event => setReason(event.target.value)} /></label>
      <button type="submit" className="expenses-link" disabled={busy}>Cancelar investimento</button>
    </form></Disclosure>}
  </EditorPanel>
}

export function InvestmentForm({ partners: initial, onClose, onSaved }: { partners: ExpensePartner[]; onClose: () => void; onSaved: (kind: Kind) => void }) {
  const client = useQueryClient(); const guard = useUnsavedChanges(); const day = today()
  const draftId = useRef(crypto.randomUUID()); const partnerDraftId = useRef(crypto.randomUUID()); const lock = useRef(false); const attempt = useRef<{ id: string; kind: Kind; body: FormValues } | null>(null)
  const [kind, setKind] = useState<Kind>('investment'); const [description, setDescription] = useState(''); const [category, setCategory] = useState<string>(investmentCategories[0])
  const [amount, setAmount] = useState(''); const [expenseDate, setExpenseDate] = useState(day); const [partnerId, setPartnerId] = useState('')
  const [partners, setPartners] = useState(initial); const [partnerName, setPartnerName] = useState(''); const [addingPartner, setAddingPartner] = useState(!initial.length)
  const [dirty, setDirty] = useState(false); const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const [uncertain, setUncertain] = useState(false)

  async function addPartner() {
    if (lock.current || !partnerName.trim()) return
    lock.current = true; setBusy(true); setError('')
    try {
      const created = await expenseApi.partner({ id: partnerDraftId.current, name: partnerName.trim() })
      setPartners(current => [...current.filter(value => value.id !== created.id), created]); setPartnerId(created.id)
      setAddingPartner(false); setPartnerName(''); partnerDraftId.current = crypto.randomUUID()
      void client.invalidateQueries({ queryKey: ['expenses'] })
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Não foi possível cadastrar o sócio.') }
    finally { lock.current = false; setBusy(false) }
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (lock.current) return
    const value = parseExpenseMoney(amount)
    if (!description.trim()) { setError('Informe a descrição.'); return }
    if (value === null) { setError('Informe um valor maior que zero, com até duas casas decimais.'); return }
    if (!validDate(expenseDate) || expenseDate > day) { setError('Informe a data, até hoje.'); return }
    if (!partnerId) { setError('Escolha o sócio que pagou.'); return }
    const sent = attempt.current ?? { id: draftId.current, kind, body: { description: description.trim(), category, amount: value, date: expenseDate, partnerId } }
    attempt.current = sent; lock.current = true; setBusy(true); setError('')
    try {
      await saveRecord(sent.id, sent.kind, sent.body)
      guard.markSaved(); setDirty(false); onSaved(sent.kind)
    } catch (cause) {
      if (cause instanceof ApiError && cause.status >= 400 && cause.status < 500) { attempt.current = null; setUncertain(false); setError(cause.message) }
      else { setUncertain(true); setError('Não foi possível confirmar o lançamento. Tente novamente para consultar ou concluir o mesmo registro. Seus dados foram preservados.') }
    } finally { lock.current = false; setBusy(false) }
  }
  return <EditorPanel title="Novo lançamento" onClose={onClose} busy={busy} hasUnsavedChanges={dirty} className="expenses-editor finance-clean">
    <form className="operation-form" onSubmit={submit} onChange={() => setDirty(true)}>
      {error && <p role="alert" className="expenses-error">{error}</p>}
      <fieldset disabled={busy || uncertain}><div className="field-grid">
        <label className="operation-field operation-field-wide">Tipo<select value={kind} onChange={event => setKind(event.target.value as Kind)}><option value="investment">Investimento: fica na parte do sócio</option><option value="refund">A devolver: a arena paga de volta ao sócio</option></select></label>
        <label className="operation-field operation-field-wide">Descrição<input required maxLength={200} value={description} onChange={event => setDescription(event.target.value)} placeholder="Ex.: bolas de beach tennis" autoFocus /></label>
        <label className="operation-field">Categoria<select value={category} onChange={event => setCategory(event.target.value)}>{investmentCategories.map(value => <option key={value} value={value}>{value}</option>)}</select></label>
        <label className="operation-field">Valor (R$)<FormattedInput format="money" required value={amount} onValueChange={setAmount} placeholder="R$ 0,00" /></label>
        <label className="operation-field">Data<input type="date" required max={day} value={expenseDate} onChange={event => setExpenseDate(event.target.value)} /></label>
        <label className="operation-field">Quem pagou<select required value={partnerId} onChange={event => setPartnerId(event.target.value)}><option value="">Escolha o sócio</option>{partners.map(value => <option key={value.id} value={value.id}>{value.name}</option>)}</select></label>
        <div className="operation-field-wide">
          {!addingPartner && <button type="button" className="expenses-link" onClick={() => setAddingPartner(true)}>+ Cadastrar sócio</button>}
          {addingPartner && <div className="expenses-inline"><label className="operation-field">Nome do sócio<input value={partnerName} maxLength={160} onChange={event => setPartnerName(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); void addPartner() } }} /></label><button type="button" disabled={!partnerName.trim()} onClick={() => void addPartner()}>Cadastrar e selecionar</button></div>}
        </div>
      </div></fieldset>
      <div className="form-actions"><button className="primary-button" type="submit" disabled={busy}>{busy ? 'Salvando…' : uncertain ? 'Tentar confirmar novamente' : 'Salvar lançamento'}</button><button className="secondary-link" type="button" disabled={busy} onClick={onClose}>Cancelar</button></div>
    </form>
  </EditorPanel>
}
