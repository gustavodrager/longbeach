import './finance-clean.css'
import { isManagement } from '../auth/access'
import { allocationChoice, allocationFields, allocationLabel, allocationOptions, type BusinessAllocation } from './businessUnits'
import { BusinessAllocationField } from './BusinessAllocationField'
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useSearchParams } from 'react-router-dom'
import { useAuth } from '../auth/authContext'
import { apiFetch } from '../../lib/http'
import { Disclosure, EditorPanel, RecordTable, useUnsavedChanges } from '../../components/managementUi'
import { Field, Notes, SaveRow, today } from '../../pages/arenaUi'
import { centsMoney } from './FinancialHistory'
import { ExpenseComposition } from './ExpenseComposition'
import { expenseBreakdown, expenseGroups, matchesControlGroup } from './monthlyExpenses'

export type ControlLine = BusinessAllocation & { id: string; label: string; direction: 'Receita' | 'Despesa'; category: 'Operação' | 'Fixa' | 'Variável' | 'Parcela' | 'Acerto'; costCenter: 'Arena' | 'Bar' | 'Escola' | 'Locações'; amountCents: number; basis: 'Informado' | 'Estimado'; source: string; sourceMonth: string | null }
export type MonthlyControl = { month: string; version: number; lines: ControlLine[]; notes: string; updatedAtUtc?: string }
type Report = { month: string; months: string[]; control: MonthlyControl | null }
const validMonth = (value: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(value)
const monthLabel = (month: string) => new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(month + '-01T12:00:00Z'))
export function controlTotals(lines: ControlLine[]) {
  const income = lines.filter(x => x.direction === 'Receita').reduce((s, x) => s + x.amountCents, 0)
  const expense = lines.filter(x => x.direction === 'Despesa').reduce((s, x) => s + x.amountCents, 0)
  const estimated = lines.filter(x => x.direction === 'Despesa' && x.basis === 'Estimado').reduce((s, x) => s + x.amountCents, 0)
  return { income, expense, result: income - expense, estimated, hasEstimates: lines.some(x => x.basis === 'Estimado') }
}
// Keeps one history note in front of the original origin, within the server limit.
const annotate = (note: string, source: string) => `${note} · ${source.replace(/^(?:(?:Copiado de|Confirmado para) [^·]+ · )+/, '')}`.slice(0, 1500)
/** Copies a reviewed month into a new one. Every value stays an estimate until someone confirms it. */
export function draftFromMonth(previous: MonthlyControl, month: string): MonthlyControl {
  return {
    month, version: 0, notes: `Aberto a partir de ${monthLabel(previous.month)}. Os valores copiados são estimativas até a confirmação.`,
    lines: previous.lines.map(line => ({ ...line, id: crypto.randomUUID(), basis: 'Estimado', sourceMonth: line.basis === 'Estimado' && line.sourceMonth ? line.sourceMonth : previous.month, source: annotate(`Copiado de ${monthLabel(previous.month)}`, line.source) })),
  }
}
/** A month with nothing to copy starts with one income and one expense at zero, the minimum the control accepts. */
export function blankControl(month: string): MonthlyControl {
  const line = (direction: ControlLine['direction'], category: ControlLine['category'], label: string): ControlLine => ({ id: crypto.randomUUID(), label, direction, category, costCenter: 'Arena', amountCents: 0, basis: 'Informado', source: 'Aberto em branco pela gestão', sourceMonth: month })
  return { month, version: 0, notes: 'Mês aberto em branco.', lines: [line('Receita', 'Operação', 'Receita a informar'), line('Despesa', 'Fixa', 'Despesa a informar')] }
}
function ValueCards({ control }: { control: MonthlyControl }) {
  const total = controlTotals(control.lines)
  return <div className="arena-metric-grid">
    <article className="arena-metric"><span className="arena-metric-label">Receitas</span><strong>{centsMoney(total.income)}</strong><small>{monthLabel(control.month)}</small></article>
    <article className="arena-metric"><span className="arena-metric-label">Despesas{total.hasEstimates ? ' previstas' : ''}</span><strong>{centsMoney(total.expense)}</strong><small>{total.hasEstimates ? `${centsMoney(total.estimated)} em despesas estimadas` : 'Valores informados'}</small></article>
    <article className="arena-metric"><span className="arena-metric-label">Resultado{total.hasEstimates ? ' estimado' : ''}</span><strong>{centsMoney(total.result)}</strong><small>Receitas menos despesas</small></article>
  </div>
}
export function MonthlyControlPage() {
  const { user } = useAuth(); const owner = Boolean(isManagement(user))
  const [params, setParams] = useSearchParams(); const cache = useQueryClient(); const guard = useUnsavedChanges()
  const rawMonth = params.get('month'); const selected = rawMonth && validMonth(rawMonth) ? rawMonth : null; const invalidMonth = Boolean(rawMonth) && !selected
  const [draftMonth, setDraftMonth] = useState<string | null>(null); const query = useQuery({ queryKey: ['monthly-control', user?.id, selected], queryFn: () => apiFetch<Report>(`/api/v1/financial-history/monthly-controls${selected ? `?month=${encodeURIComponent(selected)}` : ''}`), enabled: owner })
  const [edit, setEdit] = useState<{ base: MonthlyControl; line: ControlLine } | null>(null)
  const [staged, setStaged] = useState<MonthlyControl | null>(null); const [source, setSource] = useState<ControlLine | null>(null)
  const [copiedFrom, setCopiedFrom] = useState<string | null>(null)
  const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const [notice, setNotice] = useState('')
  const [removing, setRemoving] = useState<MonthlyControl | null>(null)
  const [removingLine, setRemovingLine] = useState<{ base: MonthlyControl; line: ControlLine } | null>(null)
  const control = query.isError ? undefined : query.data?.control; const month = query.data?.month ?? selected ?? today().slice(0, 7)
  const requestedGroup = params.get('grupo') ?? 'todos'
  const group = requestedGroup === 'receitas' || expenseGroups.some(item => item.key === requestedGroup) ? requestedGroup : 'todos'
  const visibleLines = control?.lines.filter(line => matchesControlGroup(line, group) && (!params.get('unit') || allocationChoice(line.costCenter,line) === params.get('unit'))) ?? []
  const listTitle = group === 'receitas' ? 'Receitas' : expenseGroups.find(item => item.key === group)?.label ?? 'Todos os valores'
  const currentMonth = today().slice(0, 7); const registered = query.data?.months ?? []
  // The month on screen when it has no control; otherwise the current month, if nobody opened it yet.
  const target = !query.data || query.isError ? null : !control ? month : registered.includes(currentMonth) ? null : currentMonth
  const previousMonth = target ? registered.filter(value => value < target).sort().at(-1) : undefined
  const changeMonth = (value: string) => { if (!value) return; if (!validMonth(value)) return; setDraftMonth(null); const next = new URLSearchParams(params); next.set('month', value); next.delete('acao'); next.delete('registro'); setParams(next); setNotice('') }
  const action = params.get('acao'); const recordId = params.get('registro'); const hydrated = useRef('')
  useEffect(() => {
    if (action !== 'editar' && action !== 'novo') { hydrated.current = ''; setEdit(null); return }
    const key = `${month}:${action}:${recordId}`
    if (!control || hydrated.current === key) return
    if (action === 'editar' && !control.lines.some(item => item.id === recordId)) {
      hydrated.current = key; setEdit(null); setError('Este valor não existe mais em ' + monthLabel(month) + '. Confira a lista do mês.')
      const next = new URLSearchParams(params); next.delete('acao'); next.delete('registro'); setParams(next, { replace: true, preventScrollReset: true }); return
    }
    const line = action === 'editar' ? control.lines.find(item => item.id === recordId) : { id: recordId ?? crypto.randomUUID(), label: '', direction: group === 'receitas' ? 'Receita' : 'Despesa', category: group === 'receitas' ? 'Operação' : expenseGroups.find(item => item.key === group)?.category ?? 'Fixa', costCenter: 'Arena', amountCents: 0, basis: 'Informado', source: '', sourceMonth: month } as ControlLine
    if (line) { hydrated.current = key; setEdit({ base: structuredClone(control), line: { ...line } }) }
  }, [action, recordId, control, month, group])
  const close = () => { setRemovingLine(null); setStaged(null); setCopiedFrom(null); setError(''); const next = new URLSearchParams(params); next.delete('acao'); next.delete('registro'); setParams(next, { replace: true, preventScrollReset: true }) }
  const open = (line?: ControlLine) => {
    if (!control) return
    setError(''); setNotice('')
    const next = new URLSearchParams(params); next.set('acao', line ? 'editar' : 'novo'); next.set('registro', line?.id ?? crypto.randomUUID()); setParams(next, { preventScrollReset: true })
  }
  const save = async (next: MonthlyControl) => {
    setBusy(true); setError('')
    try {
      await apiFetch(`/api/v1/financial-history/monthly-controls/${next.month}`, { method: 'PUT', body: JSON.stringify({ version: next.version, lines: next.lines, notes: next.notes }) })
      guard.markSaved(); close(); setNotice('Controle atualizado.'); const search = new URLSearchParams(params); search.set('month', next.month); search.delete('acao'); search.delete('registro'); setParams(search, { replace: true, preventScrollReset: true })
      await Promise.all([cache.invalidateQueries({ queryKey: ['monthly-control'] }), cache.invalidateQueries({ queryKey: ['dashboard-balances'] })])
    } catch (e) { setError(e instanceof Error ? e.message : 'Não foi possível salvar o controle.') } finally { setBusy(false) }
  }
  const openMonth = async (next: string, from: string) => {
    setBusy(true); setError(''); setNotice('')
    try {
      const previous = (await apiFetch<Report>(`/api/v1/financial-history/monthly-controls?month=${from}`)).control
      if (!previous) throw new Error(`Não foi possível ler ${monthLabel(from)}.`)
      setStaged(draftFromMonth(previous, next)); setCopiedFrom(from)
    } catch (e) { setError(e instanceof Error ? e.message : 'Não foi possível abrir o mês.') } finally { setBusy(false) }
  }
  const removeMonth = async (removed: MonthlyControl) => {
    setBusy(true); setError(''); setNotice('')
    try {
      await apiFetch(`/api/v1/financial-history/monthly-controls/${removed.month}?version=${removed.version}`, { method: 'DELETE' })
      setRemoving(null); setNotice(`Controle de ${monthLabel(removed.month)} excluído.`)
      const search = new URLSearchParams(params); ['month', 'grupo', 'unit', 'acao', 'registro'].forEach(key => search.delete(key)); setParams(search, { replace: true, preventScrollReset: true })
      await Promise.all([cache.resetQueries({ queryKey: ['monthly-control'] }), cache.invalidateQueries({ queryKey: ['dashboard-balances'] })])
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Não foi possível excluir o mês.')
      await cache.invalidateQueries({ queryKey: ['monthly-control'] })
    } finally { setBusy(false) }
  }
  const confirmLine = (line: ControlLine) => {
    if (!control) return
    setNotice('')
    void save({ ...control, lines: control.lines.map(item => item.id === line.id ? { ...item, basis: 'Informado', sourceMonth: control.month, source: annotate(`Confirmado para ${monthLabel(control.month)}`, item.source) } : item) })
  }
  const importReview = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]; event.target.value = ''; if (!file) return
    setError(''); setNotice('')
    try {
      if (file.size > 65536) throw new Error('A revisão deve ter até 64 KB.')
      const input = JSON.parse(await file.text()) as MonthlyControl
      if (!input || !/^20\d{2}-(0[1-9]|1[0-2])$/.test(input.month) || !Number.isInteger(input.version) || !Array.isArray(input.lines) || !input.lines.length || input.lines.length > 100 || typeof input.notes !== 'string' || input.lines.some(line => !line || typeof line.id !== 'string' || typeof line.label !== 'string' || !['Receita', 'Despesa'].includes(line.direction) || !Number.isSafeInteger(line.amountCents) || line.amountCents < 0 || !['Informado', 'Estimado'].includes(line.basis) || typeof line.source !== 'string')) throw new Error('A revisão não contém um controle mensal válido.')
      setCopiedFrom(null); setStaged(input)
    } catch (e) { setError(e instanceof Error ? e.message : 'Não foi possível ler a revisão.') }
  }
  if (!owner) return <main className="operation-page arena-page finance-clean"><h1>Controle mensal</h1><p role="alert">Disponível para a gestão.</p></main>
  return <main className="operation-page arena-page finance-clean monthly-control">
    <header className="page-heading"><div><h1>Controle mensal</h1></div>{control && <button className="primary-button" onClick={() => open()}>Adicionar valor</button>}</header>
    <div className="compact-filters"><Field label="Competência" type="month" value={draftMonth ?? selected ?? month} onChange={value => { setDraftMonth(value && !validMonth(value) ? value : null); changeMonth(value) }} />{Boolean(query.data?.months.length) && <Field label="Meses registrados" value={month} onChange={changeMonth} options={[...new Set([month, ...query.data!.months])].sort().reverse().map(value => ({ value, label: monthLabel(value) }))} />}</div>
    {invalidMonth && <p role="status" className="arena-hint">A competência “{rawMonth}” não é válida; use o formato AAAA-MM. Mostrando o mês mais recente.</p>}{draftMonth && <p role="status" className="arena-hint">Informe a competência como AAAA-MM ou escolha em “Meses registrados”.</p>}
    {query.isPending && <p role="status">Carregando controle…</p>}{query.isError && <p role="alert">Não foi possível carregar. <button onClick={() => void query.refetch()}>Tentar novamente</button></p>}
    {error && !edit && !staged && !removing && !removingLine && <p role="alert" className="arena-message arena-error">{error}</p>}{notice && <p role="status">{notice}</p>}
    {target && previousMonth && <p className="monthly-open-month"><button type="button" className={control ? 'secondary-link' : 'primary-button'} disabled={busy} onClick={() => void openMonth(target, previousMonth)}>Abrir {monthLabel(target)}</button><span>Copia os valores de {monthLabel(previousMonth)} para você conferir.</span></p>}
    {target && !control && !previousMonth && <p className="monthly-open-month"><button type="button" className="primary-button" disabled={busy} onClick={() => void save(blankControl(target))}>Começar {monthLabel(target)}</button><span>Cria uma receita e uma despesa zeradas para você preencher.</span></p>}
    {control ? <><ValueCards control={control} />
      <ExpenseComposition totals={expenseBreakdown(control.lines)} month={month} activeGroup={group} unit={params.get('unit')??undefined} showOther={control.lines.some(line => matchesControlGroup(line, 'outras'))} />
      {control.lines.some(line => line.basis === 'Estimado') && <p className="arena-hint">Valores a confirmar: {control.lines.filter(line => line.basis === 'Estimado').length} de {control.lines.length}. Use “Confirmar” quando o valor estiver certo ou “Editar” para corrigir.</p>}
      <nav className="monthly-group-links" aria-label="Outros valores do mês"><Link to={`?${new URLSearchParams({ month, ...(params.get('unit') ? {unit:params.get('unit')!} : {}) })}`} preventScrollReset aria-current={group === 'todos' ? 'page' : undefined}>Todos os valores</Link><Link to={`?${new URLSearchParams({ month, grupo: 'receitas', ...(params.get('unit') ? {unit:params.get('unit')!} : {}) })}`} preventScrollReset aria-current={group === 'receitas' ? 'page' : undefined}>Receitas</Link></nav>
      <Field label="Unidade / destinação" value={params.get('unit')??''} onChange={value=>{const next=new URLSearchParams(params);if(value)next.set('unit',value);else next.delete('unit');setParams(next)}} options={[{value:'',label:'Todas · inclui compartilhados e a classificar'},...allocationOptions]} /><p className="arena-hint">Indicadores: mês completo. Lista: filtros selecionados.</p><Disclosure title="Unidade e rateio"><p>Compartilhados ainda não foram rateados. Classificar não altera valores nem confirma pagamentos.</p></Disclosure><div className="monthly-list-heading"><h2>{listTitle}</h2><p>{visibleLines.length} {visibleLines.length === 1 ? 'registro' : 'registros'}{group !== 'todos' ? ` · ${centsMoney(visibleLines.reduce((sum, line) => sum + line.amountCents, 0))}` : ''}</p></div>
      {visibleLines.length ? <RecordTable label="Receitas e despesas do mês" columns={['Descrição', 'Área', 'Unidade / destinação', 'Tipo', 'Valor', 'Base', 'Ações']} rows={visibleLines.map(line => ({ key: line.id, cells: [line.label, line.costCenter, allocationLabel(line.costCenter,line), `${line.direction} · ${line.category}`, centsMoney(line.amountCents), line.basis === 'Estimado' ? `Estimativa · ${line.sourceMonth ? monthLabel(line.sourceMonth) : 'Referência pendente'}` : 'Informado', <span className="arena-record-actions">{line.basis === 'Estimado' && <button type="button" disabled={busy} aria-label={`Confirmar ${line.label}`} onClick={() => confirmLine(line)}>Confirmar</button>}<button type="button" aria-label={`Editar ${line.label}`} onClick={() => open(line)}>Editar</button><button type="button" aria-label={`Ver origem de ${line.label}`} onClick={() => setSource(line)}>Origem</button></span>] }))} /> : <p>Nenhum registro neste grupo para {monthLabel(month)}.</p>}
      <Disclosure title="Conferência do mês"><p className="detail-notes">{control.notes}</p><p>Atualizado: {control.updatedAtUtc ? new Date(control.updatedAtUtc).toLocaleString('pt-BR') : 'A confirmar'}</p><p>Este controle reúne o resultado mensal. Os pagamentos e saldos bancários mantêm seus registros de origem.</p></Disclosure>
      <p><button type="button" className="text-button" disabled={busy} onClick={() => { setError(''); setNotice(''); setRemoving(control) }}>Excluir mês</button></p>
    </> : !query.isPending && !query.isError && <p>Nenhum controle registrado nesta competência.</p>}
    <Disclosure title="Importar revisão"><label className="operation-field">Arquivo de revisão<input type="file" accept=".json,application/json" onChange={event => void importReview(event)} /></label><p className="arena-hint">Os valores são apresentados para conferência antes de salvar.</p></Disclosure>
    {removing && <EditorPanel className="finance-clean" title="Excluir mês?" busy={busy} onClose={() => { setRemoving(null); setError('') }}>
      <p><strong>{monthLabel(removing.month)}</strong> · {removing.lines.length} valores</p>
      <p>Receitas {centsMoney(controlTotals(removing.lines).income)} · Despesas {centsMoney(controlTotals(removing.lines).expense)}</p>
      <p>Todos os valores deste controle serão excluídos. Não dá para desfazer pela tela.</p>
      <p className="arena-hint">Despesas, pagamentos e saldos registrados nas outras telas não mudam.</p>
      {error && <p className="arena-message arena-error" role="alert">{error}</p>}
      <div className="form-actions">
        <button type="button" className="secondary-link" disabled={busy} onClick={() => { setRemoving(null); setError('') }}>Cancelar</button>
        <button type="button" className="primary-button" disabled={busy} onClick={() => void removeMonth(removing)}>{busy ? 'Excluindo…' : `Excluir ${monthLabel(removing.month)}`}</button>
      </div>
    </EditorPanel>}
    {source && <EditorPanel className="finance-clean" title="Origem do valor" onClose={() => setSource(null)}><h3>{source.label} · {centsMoney(source.amountCents)}</h3><p className="detail-notes">{source.source}</p></EditorPanel>}
    {edit && <EditorPanel className="finance-clean" title="Editar valor do mês" busy={busy} onClose={close}><LineForm key={edit.line.id} initial={edit.line} month={edit.base.month} busy={busy} error={removingLine ? '' : error} cancel={close} submit={line => void save({ ...edit.base, lines: edit.base.lines.some(x => x.id === line.id) ? edit.base.lines.map(x => x.id === line.id ? line : x) : [...edit.base.lines, line] })} remove={edit.base.lines.some(x => x.id === edit.line.id) ? () => { setError(''); setRemovingLine(edit) } : undefined} /></EditorPanel>}
    {removingLine && <EditorPanel className="finance-clean" title="Excluir valor?" busy={busy} onClose={() => { setRemovingLine(null); setError('') }}>
      <p><strong>{removingLine.line.label}</strong> · {centsMoney(removingLine.line.amountCents)} · {monthLabel(removingLine.base.month)}</p>
      <p>O valor sai deste controle. A gravação fica na auditoria.</p>
      {error && <p className="arena-message arena-error" role="alert">{error}</p>}
      <div className="form-actions">
        <button type="button" className="secondary-link" disabled={busy} onClick={() => { setRemovingLine(null); setError('') }}>Cancelar</button>
        <button type="button" className="primary-button" disabled={busy} onClick={() => void save({ ...removingLine.base, lines: removingLine.base.lines.filter(x => x.id !== removingLine.line.id) })}>{busy ? 'Excluindo…' : 'Excluir valor'}</button>
      </div>
    </EditorPanel>}
    {staged && <EditorPanel className="finance-clean monthly-control" title={copiedFrom ? `Abrir ${monthLabel(staged.month)}` : 'Conferir revisão mensal'} busy={busy} onClose={close}><p>{monthLabel(staged.month)} · {staged.lines.length} valores</p>{copiedFrom && <p className="arena-hint">Copiados de {monthLabel(copiedFrom)} como estimativas. Depois de salvar, confirme, corrija ou exclua cada um.</p>}<ValueCards control={staged} />{error && <p role="alert">{error}</p>}<RecordTable label="Valores da revisão" columns={['Descrição','Unidade / destinação','Valor','Base']} rows={staged.lines.map(line => ({ key: line.id, cells: [line.label, allocationLabel(line.costCenter,line), centsMoney(line.amountCents), line.basis] }))} /><Disclosure title="Origem e observações"><p className="detail-notes">{staged.notes}</p>{staged.lines.map(line => <p key={line.id}><strong>{line.label}:</strong> {line.source}</p>)}</Disclosure><form onSubmit={event => { event.preventDefault(); void save(staged) }}><SaveRow busy={busy} onCancel={close} label="Salvar controle mensal" /></form></EditorPanel>}
  </main>
}
function LineForm({ initial, month, busy, error, submit, cancel, remove }: { initial: ControlLine; month: string; busy: boolean; error: string; submit: (line: ControlLine) => void; cancel: () => void; remove?: () => void }) {
  const [line, setLine] = useState(initial); const [amount, setAmount] = useState((initial.amountCents / 100).toFixed(2))
  const update = (key: keyof ControlLine, value: string | null) => setLine(current => ({ ...current, [key]: value }))
  const send = (event: FormEvent) => { event.preventDefault(); const numeric = Number(amount); const confirmed = initial.basis === 'Estimado' && line.basis === 'Informado' && line.sourceMonth === initial.sourceMonth; if (Number.isFinite(numeric)) submit({ ...line, sourceMonth: confirmed ? month : line.sourceMonth, ...allocationFields(allocationChoice(line.costCenter,line)), amountCents: Math.round(numeric * 100) }) }
  return <form onSubmit={send}>{error && <p role="alert">{error}</p>}<div className="field-grid">
    <Field label="Descrição" required value={line.label} onChange={v => update('label', v)} />
    <Field label="Valor (R$)" required type="money" min={0} value={amount} onChange={setAmount} />
    <Field label="Movimento" value={line.direction} onChange={v => setLine(current => ({ ...current, direction: v as ControlLine['direction'], category: v === 'Receita' ? 'Operação' : current.category }))} options={['Receita', 'Despesa']} />
    <Field label="Tipo" value={line.category} onChange={v => update('category', v)} options={[{ value: 'Operação', label: 'Operação / outras' }, { value: 'Fixa', label: 'Despesa fixa' }, { value: 'Variável', label: 'Despesa variável' }, { value: 'Parcela', label: 'Parcela' }, { value: 'Acerto', label: 'Acerto / devolução' }]} />
    <Field label="Área" value={line.costCenter} onChange={v => setLine(current=>({...current,costCenter:v as ControlLine['costCenter'],...allocationFields(allocationChoice(v,{}))}))} options={['Arena', 'Bar', 'Escola', 'Locações']} />
    <BusinessAllocationField origin={line.costCenter} value={line} onChange={value=>setLine(current=>({...current,...value}))} />
    <Field label="Base do valor" value={line.basis} onChange={v => update('basis', v)} options={['Informado', 'Estimado']} />
    <Field label="Mês de referência" type="month" required={line.basis === 'Estimado'} value={line.sourceMonth ?? ''} onChange={v => update('sourceMonth', v || null)} />
    <Notes label="Origem e motivo da alteração" value={line.source} onChange={v => update('source', v)} />
  </div><p className="arena-hint">Competência: {monthLabel(month)}.</p><SaveRow busy={busy} onCancel={cancel} label="Salvar valor" />{remove && <button type="button" className="secondary-link monthly-remove" disabled={busy} onClick={remove}>Excluir deste mês</button>}</form>
}
