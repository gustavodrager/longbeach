import { formatMonth, formatPhone } from '../lib/inputFormatting'
import { CustomerPicker } from '../features/customers/CustomerPicker'
import { createContext, useContext, useEffect, useId, useRef, useState, type ReactNode, type Dispatch, type SetStateAction } from 'react'
import { useUnsavedChanges } from '../components/managementUi'
import { Link } from 'react-router-dom'
import { useOperations } from '../features/operations/DemoDataProvider'
import type { Reservation, FinanceEntry } from '../features/arena/types'
import type { RentalGroup, RentalMember, RentalMonth } from '../features/arena/rentals'
import { weekDays } from '../features/arena/rentals'
import { RentalMusicPreferences } from '../features/arena/RentalMusicPreferences'
import { allocationChoice, allocationFields } from '../features/finance/businessUnits'
import { DetailList, Feedback, Field, Group, Notes, SaveRow, Status, currency, displayDate, today, useSave } from './arenaUi'

const RentalEditingContext = createContext<{active: string; setActive: Dispatch<SetStateAction<string>>}>({active: '', setActive: () => {}})
export function RentalEditingScope({children}: {children: ReactNode}) {
  const [active, setActive] = useState('')
  return <RentalEditingContext.Provider value={{active,setActive}}>{children}</RentalEditingContext.Provider>
}
export function useRentalEditing() { return useContext(RentalEditingContext) }
function useInlineDraft<T>() {
  const [draft, setValue] = useState<T | null>(null)
  const scope = useRentalEditing()
  const id = useId()
  useEffect(() => () => scope.setActive(current => current === id ? '' : current), [id, scope.setActive])
  function setDraft(value: T | null) {
    if (value !== null && scope.active && scope.active !== id) return
    scope.setActive(value === null ? '' : id)
    setValue(value)
  }
  return [draft, setDraft] as const
}

export function MeetingInline({ meeting }: { meeting: Reservation }) {
  const data = useOperations()
  const [draft, setDraft] = useInlineDraft<Reservation>()
  const {active} = useRentalEditing()
  const save = useSave()
  const locked = meeting.date < today() || meeting.status === 'Concluída'
  return <article className="rental-inline-record">
    <strong>{displayDate(meeting.date)} · {meeting.startTime}–{meeting.endTime}</strong>
    <span>{data.courts.find(c => c.id === meeting.courtId)?.name}</span><Status>{meeting.status}</Status>
    <Feedback action={save} />
    {draft ? <InlineFormGuard busy={save.busy} onCancel={() => setDraft(null)}><form className="operation-form" onSubmit={async event => {
      event.preventDefault()
      if (await save.run(() => data.saveReservation(draft, meeting.id), 'Encontro atualizado.')) setDraft(null)
    }}><fieldset disabled={save.busy}><p>Somente este encontro. A mensalidade e o horário semanal permanecem como combinados.</p>
      <Group title="Editar encontro">
        <Field label="Nome do encontro" value={draft.name} required onChange={name => setDraft({...draft, name})} />
        <Field label="Quadra do encontro" value={draft.courtId} options={data.courts.map(c => ({value:c.id,label:c.name}))} onChange={courtId => setDraft({...draft,courtId})} />
        <Field label="Data do encontro" type="date" required value={draft.date} onChange={date => setDraft({...draft,date})} />
        <Field label="Início do encontro" type="time" required value={draft.startTime} onChange={startTime => setDraft({...draft,startTime})} />
        <Field label="Término do encontro" type="end-time" required value={draft.endTime} onChange={endTime => setDraft({...draft,endTime})} />
        <Field label="Situação do encontro" value={draft.status} options={['Confirmada','Chegou','Concluída','Cancelada']} onChange={status => setDraft({...draft,status:status as Reservation['status']})} />
        <Notes value={draft.notes} onChange={notes => setDraft({...draft,notes})} />
      </Group><SaveRow label="Salvar encontro" busy={save.busy} onCancel={() => setDraft(null)} />
    </fieldset></form></InlineFormGuard> : data.canWrite('reservations') && !locked ? <button className="secondary-link" disabled={Boolean(active)} onClick={() => setDraft(meeting)}>Editar encontro</button> : <small>Histórico preservado.</small>}
  </article>
}

type PaymentMethod = 'PixPagBank' | 'PixC6' | 'Outro'
const paymentMethods: { value: PaymentMethod; label: string }[] = [
  { value: 'PixPagBank', label: 'Pix · PagBank' }, { value: 'PixC6', label: 'Pix · C6' }, { value: 'Outro', label: 'Dinheiro ou outra forma' },
]
function paymentMethodLabel(entry: FinanceEntry) {
  return entry.receiptSource === 'CourtPix' ? `Pix · ${entry.receivingAccount ?? 'conta não informada'}` : 'Dinheiro ou outra forma'
}
function receiptFor(method: PaymentMethod): Pick<FinanceEntry, 'receiptSource' | 'receivingAccount'> {
  return method === 'Outro' ? { receiptSource: null, receivingAccount: null } : { receiptSource: 'CourtPix', receivingAccount: method === 'PixPagBank' ? 'PagBank' : 'C6' }
}

export function MonthlyCharge({month, entry}: {month: RentalMonth; entry?: FinanceEntry}) {
  const data = useOperations()
  const save = useSave()
  const [draft, setDraft] = useInlineDraft<{ mode: 'pay' | 'edit'; entry: FinanceEntry; method: PaymentMethod }>()
  const {active} = useRentalEditing()
  const id = useRef(crypto.randomUUID())
  const canWrite = data.canWrite('financeEntries')
  const blank = (): FinanceEntry => ({id:id.current,name:`Mensalista · ${month.name}`,direction:'Receber',origin:'Locações',amount:month.amount ?? 0,dueDate:month.dueDate,status:'Pendente',paidDate:'',notes:'',sourceKind:'rentalMonths',sourceId:month.id,month:month.month})
  async function submit() {
    if (!draft) return
    const row: FinanceEntry = draft.mode === 'pay'
      ? { ...draft.entry, status: 'Pago', paidDate: draft.entry.paidDate || today(), ...receiptFor(draft.method), ...allocationFields('quadra') }
      : { ...draft.entry, ...allocationFields(allocationChoice(draft.entry.origin, draft.entry)) }
    if (await save.run(() => data.saveFinanceEntry(row, row.id), draft.mode === 'pay' ? 'Pagamento registrado.' : 'Mensalidade salva.')) setDraft(null)
  }
  return <div className="rental-inline-record">
    {entry ? <DetailList items={[["Mensalidade",currency(entry.amount)],["Vencimento",displayDate(entry.dueDate)],["Situação",entry.status === 'Pago' ? `Pago em ${displayDate(entry.paidDate)} · ${paymentMethodLabel(entry)}` : entry.status]]} /> : <p>Mensalidade deste mês ainda não lançada. Defina valor e vencimento no acordo para que ela seja lançada ao confirmar os encontros, ou lance agora.</p>}
    <Feedback action={save} />
    {draft ? <InlineFormGuard busy={save.busy} onCancel={() => setDraft(null)}><form className="operation-form" onSubmit={event => { event.preventDefault(); void submit() }}><fieldset disabled={save.busy}>
      {draft.mode === 'pay' ? <Group title={`Pagamento de ${formatMonth(month.month)}`}>
        <p>Valor: <strong>{currency(draft.entry.amount)}</strong></p>
        <Field label="Data do pagamento" type="date" required value={draft.entry.paidDate || today()} onChange={paidDate => setDraft({...draft, entry: {...draft.entry, paidDate}})} />
        <Field label="Forma de pagamento" value={draft.method} options={paymentMethods} onChange={method => setDraft({...draft, method: method as PaymentMethod})} />
      </Group> : <Group title={`Mensalidade de ${formatMonth(month.month)}`}>
        <Field label="Valor (R$)" type="money" min={0.01} step="0.01" required value={draft.entry.amount} onChange={v => setDraft({...draft, entry: {...draft.entry, amount: Number(v)}})} />
        <Field label="Vencimento" type="date" required value={draft.entry.dueDate} onChange={dueDate => setDraft({...draft, entry: {...draft.entry, dueDate}})} />
      </Group>}
      <SaveRow label={draft.mode === 'pay' ? 'Confirmar pagamento' : 'Salvar mensalidade'} busy={save.busy} onCancel={() => setDraft(null)} />
    </fieldset></form></InlineFormGuard> : canWrite && entry?.status === 'Pendente' ? <div className="rental-card-actions">
      <button className="primary-button" disabled={Boolean(active)} onClick={() => setDraft({ mode: 'pay', entry: { ...entry, paidDate: today() }, method: 'PixPagBank' })}>Marcar como pago</button>
      <button className="secondary-link" disabled={Boolean(active)} onClick={() => setDraft({ mode: 'edit', entry, method: 'PixPagBank' })}>Editar valor ou vencimento</button>
    </div> : canWrite && !entry ? <button className="secondary-link" disabled={Boolean(active)} onClick={() => setDraft({ mode: 'edit', entry: blank(), method: 'PixPagBank' })}>Lançar mensalidade</button>
      : entry?.status === 'Pago' ? <p><Link to={`/financeiro/${entry.id}`}>Ver no financeiro</Link></p> : null}
  </div>
}

export function InlineFormGuard({children, busy, onCancel}: {children: ReactNode; busy: boolean; onCancel: () => void}) {
  const guard = useUnsavedChanges()
  const dirty = useRef(false)
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const leave = (event: BeforeUnloadEvent) => { if (dirty.current) {event.preventDefault(); event.returnValue = ''} }
    window.addEventListener('beforeunload', leave)
    root.current?.querySelector<HTMLInputElement>('input:not([disabled]), select:not([disabled])')?.focus()
    return () => {window.removeEventListener('beforeunload', leave); guard.markSaved()}
    // This editor owns one lifetime; event handlers use a mutable dirty flag.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => {if (!guard.dirty) dirty.current = false}, [guard.dirty])
  return <div ref={root} className="rental-inline-form" onChangeCapture={() => {dirty.current = true; guard.setDirty(true)}} onInvalidCapture={event => {
    let parent = event.target as HTMLElement | null
    while (parent) {if (parent instanceof HTMLDetailsElement) parent.open = true; parent = parent.parentElement}
  }} onClickCapture={event => {
    const button = (event.target as HTMLElement).closest('button')
    if (button?.type === 'button' && button.textContent?.trim() === 'Cancelar') {
      event.preventDefault(); event.stopPropagation()
      if (!busy && (!dirty.current || window.confirm('Descartar as alterações não salvas?'))) {guard.markSaved(); onCancel()}
    } else if (button?.type === 'button') {dirty.current = true; guard.setDirty(true)}
  }}>{children}</div>
}

export function MemberInline({group, member}: {group: RentalGroup; member: RentalMember}) {
  const data = useOperations()
  const save = useSave()
  const [draft, setDraft] = useInlineDraft<{group: RentalGroup; member: RentalMember; role: string}>()
  const {active: editing} = useRentalEditing()
  const role = member.id === group.organizerId ? 'Responsável' : member.id === group.backupId ? 'Suplente' : 'Integrante'
  return <article className="rental-inline-record"><strong>{member.name}</strong><small>{role} · {member.status}</small>{member.phone && <span>{formatPhone(member.phone)}</span>}<Feedback action={save} />
    {draft ? <InlineFormGuard busy={save.busy} onCancel={() => setDraft(null)}><form className="operation-form" onSubmit={async event => {
      event.preventDefault()
      const base = draft.group
      const active = draft.member.status === 'Ativo'
      const organizerId = active && draft.role === 'Responsável' ? member.id : base.organizerId === member.id ? '' : base.organizerId
      const backupId = active && draft.role === 'Suplente' ? member.id : base.backupId === member.id ? '' : base.backupId
      if (await save.run(() => data.saveRentalGroup({...base,organizerId,backupId,members:base.members.map(m => m.id === member.id ? {...draft.member,name:draft.member.name.trim()} : m)},base.id), 'Integrante atualizado.')) setDraft(null)
    }}><fieldset disabled={save.busy}>{data.customerRegistryEnabled ? <><CustomerPicker scope="projects" contextKey={`member-inline:${group.id}:${member.id}`} label="Cliente do integrante" disabled={save.busy} required={Boolean(member.customerId)} value={draft.member.customerId?{id:draft.member.customerId,name:draft.member.name}:null} onChange={person=>setDraft({...draft,member:{...draft.member,customerId:person?.id??null,name:person?.name??member.name,phone:person?person.id===draft.member.customerId?draft.member.phone:'':!member.customerId?member.phone:''}})} /><p className="arena-hint">Nome e telefone são mantidos no cadastro único. Este vínculo não concede acesso ao grupo ou às contas. Trocar a pessoa vinculada exige gestão.</p></> : <><Field label="Nome do integrante" required value={draft.member.name} onChange={name => setDraft({...draft,member:{...draft.member,name}})} /><Field label="Telefone do integrante" type="tel" value={draft.member.phone} onChange={phone => setDraft({...draft,member:{...draft.member,phone}})} /></>}<Field label="Função no grupo" value={draft.role} options={['Integrante','Responsável','Suplente']} onChange={role => setDraft({...draft,role})} /><Field label="Situação do integrante" value={draft.member.status} options={['Ativo','Inativo']} onChange={status => setDraft({...draft,member:{...draft.member,status:status as RentalMember['status']}})} /><p>Presenças e registros anteriores são preservados. Definir um novo responsável ou suplente substitui essa função no cadastro atual.</p><SaveRow label="Salvar integrante" busy={save.busy} onCancel={() => setDraft(null)} /></fieldset></form></InlineFormGuard> : data.canWrite('rentalGroups') && <button className="secondary-link" disabled={Boolean(editing)} onClick={() => setDraft({group,member,role})}>Editar integrante</button>}
  </article>
}


export function QuickGroupEditor({group, onClose}: {group: RentalGroup; onClose: () => void}) {
  const data = useOperations()
  const save = useSave()
  const [draft, setDraft] = useState(group)
  return <InlineFormGuard busy={save.busy} onCancel={onClose}><form className="operation-form" onSubmit={async event => {
    event.preventDefault()
    if (await save.run(() => data.saveRentalGroup({...draft,name:draft.name.trim(),backupId:draft.organizerId === draft.backupId ? '' : draft.backupId},group.id))) onClose()
  }}><Feedback action={save} /><fieldset disabled={save.busy}><Group title="Editar grupo">
    <Field label="Nome do grupo" required value={draft.name} onChange={name => setDraft({...draft,name})} />
    <Field label="Responsável pelo grupo" value={draft.organizerId} options={[{value:'',label:'A confirmar'},...draft.members.filter(m=>m.status==='Ativo').map(m=>({value:m.id,label:m.name}))]} onChange={organizerId=>setDraft({...draft,organizerId})} />
    <Field label="Quadra" required value={draft.courtId} options={data.courts.map(c=>({value:c.id,label:c.name}))} onChange={courtId=>setDraft({...draft,courtId})} />
    <Field label="Dia da semana" value={draft.weekDay} options={weekDays.map((label,index)=>({value:String(index),label}))} onChange={v=>setDraft({...draft,weekDay:Number(v)})} />
    <Field label="Início" type="time" required value={draft.startTime} onChange={startTime=>setDraft({...draft,startTime})} />
    <Field label="Término" type="end-time" required value={draft.endTime} onChange={endTime=>setDraft({...draft,endTime})} />
    {data.canRead('financeEntries') && <Field label="Valor mensal (R$)" type="money" min={0} step="0.01" disabled={!data.canWrite('financeEntries')} value={draft.monthlyAmount??''} onChange={v=>setDraft({...draft,monthlyAmount:v===''?null:Number(v)})} />}
  </Group><RentalMusicPreferences value={draft.musicPreferences} onChange={musicPreferences => setDraft({...draft,musicPreferences})} /><p>Altera o acordo para meses ainda não gerados. Encontros, cobranças e presenças existentes são preservados; edite-os na ficha do grupo.</p><SaveRow label="Salvar grupo" busy={save.busy} onCancel={onClose} /></fieldset></form></InlineFormGuard>
}
