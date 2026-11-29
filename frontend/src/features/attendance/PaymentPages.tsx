import { tabTitle } from './tabTitle'
import { FormattedInput } from '../../components/FormattedInput'
import { hasPermission, hasStaffAction, hasStaffMenu } from '../auth/access'
import { TabCustomerIdentification } from './TabCustomerIdentification'
import { splitPayment } from './splitPayment'
import { CopyPix } from '../../components/CopyPix'
import { useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { PaymentDestination, TabSettlement } from './TabSettlement'
import { Logo } from '../../components/Logo'
import { ApiError } from '../../lib/http'
import { useAuth } from '../auth/authContext'
import { Header, Feedback, Summary, PaymentStatus, Icon, BalanceState } from './components'
import { BarFrame, LoadState, useBarConnection } from './Core'
import { readPaymentCheckpoint, type PaymentCheckpoint, type ManualPaymentInput } from './manualPayment'
import { DirectSalesPendingNotice, useDirectSalesPending, withDirectPaymentRecovery, withDirectSalesSettled } from './directSalesPending'
import { dateTime, isOpen, money, parseAmount, paymentLabel, postBar, useBarCommand, useBarData, useIntent, type CashSession, type Tab, type TabPayment } from './api'
import './service-clean.css'

export function PixDetails({ payment, busy, refresh }: { payment: TabPayment; busy: boolean; refresh: () => void }) {
  const pix = payment.method === 'Pix'; const method = paymentLabel(payment) ?? 'Pagamento'
  const title = payment.state === 'Approved' ? `${method} confirmado` : payment.state === 'Pending' ? pix ? 'Esperando o Pix' : 'Esperando confirmação' : `${method} não confirmado`
  return <section className="ux-panel ux-payment-state"><h2>{title}</h2><PaymentStatus payment={payment} /><p className="ux-amount">{money(payment.amount)}</p>{pix && payment.state === 'Pending' && <><p>Estamos aguardando a confirmação do pagamento. Você pode abrir seu banco e voltar a esta página. Não pague novamente.</p>{payment.qrImageUrl && <img className="lb-pix-qr" src={payment.qrImageUrl} alt="QR Code para pagar com Pix" referrerPolicy="no-referrer" />}{payment.pixText && <CopyPix code={payment.pixText} />}<p className="ux-note">Válido até {dateTime(payment.expiresAtUtc)}</p></>}{(pix || payment.method === 'CreditCard') && <button className="ux-button secondary" disabled={busy} onClick={refresh}><Icon name="clock" />Consultar confirmação</button>}</section>
}

export function ReceivePage() {
  const { tabId = '' } = useParams(); const { user } = useAuth()
  return <ReceiveFlow key={`${user?.id}:${tabId}`} />
}

function ReceiveFlow() {
  const { tabId = '' } = useParams(); const [params, setParams] = useSearchParams(); const query = useBarData<Tab>(`/tabs/${tabId}`)
  const { user } = useAuth(); const sessions = useBarData<CashSession[]>('/cash/sessions', Boolean(hasPermission(user, 'bar:cash:operate')))
  const directPending = useDirectSalesPending(tabId, user?.id)
  const [cancellationBlocked, setCancellationBlocked] = useState(false)
  const command = useBarCommand(); const intent = useIntent(`payment:${tabId}`); const navigate = useNavigate()
  const [portion, setPortion] = useState<'all' | 'part' | 'split' | null>('all'); const [method, setMethod] = useState(''); const [value, setValue] = useState(''); const [tendered, setTendered] = useState('')
  const connection = useBarConnection()
  const [authorization, setAuthorization] = useState('');
  const [people, setPeople] = useState('2')
  const checkpointKey = `lb-payment-v1:${user?.id}:${tabId}`
  const [checkpoint, updateCheckpoint] = useState<PaymentCheckpoint | null>(() => readPaymentCheckpoint(checkpointKey))
  function setCheckpoint(value: PaymentCheckpoint | null) {
    if (value) localStorage.setItem(checkpointKey, JSON.stringify(value))
    else localStorage.removeItem(checkpointKey)
    updateCheckpoint(value)
  }
  const tab = query.data; const unavailable = query.isError || query.isLoading; const canReceive = !directPending.blocked && !cancellationBlocked && !unavailable && connection.online && !query.isFetching && tab?.state === 'Open' && Boolean(hasPermission(user, 'bar:sales:operate') && hasStaffMenu(user,'bar.receive') && hasStaffAction(user,'bar.receive')); const paymentId = params.get('paymentId'); const payment = tab?.payments.find(row => paymentId ? row.id === paymentId : checkpoint && row.operationId === checkpoint.operationId) ?? (checkpoint?.payment?.id === paymentId ? checkpoint.payment : undefined)
  const awaitingConfirmation = Boolean(checkpoint && !tab?.payments.some(row => row.operationId === checkpoint.operationId))
  const formLocked = command.busy || awaitingConfirmation || !canReceive
  const division = splitPayment(tab?.payable ?? 0, people)
  const amount = portion === 'all' ? tab?.payable ?? 0 : portion === 'split' ? division?.first ?? NaN : parseAmount(value); const session = sessions.data?.find(row => isOpen(row) && row.openedBy === user?.id)
  const terminal = ['Debit', 'Credit', 'PixTerminal'].includes(method)
  const changed = () => { intent('pay', true) }
  async function sendManual(input: ManualPaymentInput, recovering = false) {
    if (cancellationBlocked) { command.setError('Confirme primeiro o cancelamento pendente.'); return }
    if (!connection.online || query.isError) { command.setError('Reconecte e atualize a comanda antes de confirmar.'); return }
    const send = async (signal?: AbortSignal) => {
      // Persist the exact request before sending. A retry never generates a new charge.
      setCheckpoint({ operationId: input.operationId, input })
      return postBar<TabPayment>(`/tabs/${tabId}/payments`, input, signal)
    }
    const result = await command.run(() => recovering ? withDirectPaymentRecovery(tabId, send) : withDirectSalesSettled(tabId, send))
    if (result.ok) {
      setCheckpoint(null); intent('pay', true)
      const latest = await query.refetch()
      const notice = { tabId, paymentId: result.value.id, title: tab ? tabTitle(tab) : 'Comanda' }
      if (latest.data && !latest.isError && latest.data.due > 0) {
        setParams({}); setPortion('all'); setMethod(''); setValue(''); setTendered(''); setAuthorization('')
        command.setMessage('Pagamento recebido. Confira o saldo restante.')
      } else navigate(hasStaffMenu(user,'bar.tabs') ? '/atendimento/comandas' : '/atendimento/receber', { state: { paymentNotice: notice } })
    }
    else if (result.error instanceof ApiError && [400, 422].includes(result.error.status)) setCheckpoint(null)
  }
  const cashReceived = tendered.trim() === '' ? amount : parseAmount(tendered)
  async function pay() {
    if (cancellationBlocked) { command.setError('Confirme primeiro o cancelamento pendente.'); return }
    if (awaitingConfirmation) { command.setError('Confira primeiro o pagamento pendente.'); return }
    if (!canReceive || !tab) { command.setError('Atualize a comanda aberta antes de receber.'); return }
    if (!Number.isFinite(amount) || amount <= 0 || amount > tab.payable) { command.setError('Confira o valor deste pagamento.'); return }
    if (method === 'Cash' && (!session || !Number.isFinite(cashReceived) || cashReceived < amount)) { command.setError('Confira seu caixa e o dinheiro recebido.'); return }
    if (!terminal && method !== 'Cash') return
    await sendManual({ operationId: intent('pay'), method: terminal ? 'TerminalManual' : 'Cash', amount,
      sessionId: method === 'Cash' ? session?.id : undefined, tendered: method === 'Cash' ? cashReceived : amount,
      terminalType: terminal ? method === 'PixTerminal' ? 'Pix' : method : undefined,
      terminalApproved: terminal, authorization: authorization || null })
  }
  async function refresh() { if (!payment) return; await command.run(() => postBar<TabPayment>(`/tabs/${tabId}/payments/${payment.id}/refresh`, {})) }
  return <BarFrame className="lb-service-payment"><div className="ux-receive-page"><Header title={tab ? `Receber · ${tabTitle(tab)}` : 'Receber'} back={hasStaffMenu(user,'bar.tabs')?`/atendimento/comandas/${tabId}`:'/atendimento/receber'} /><LoadState query={query} /><Feedback {...command} /><DirectSalesPendingNotice tabId={tabId} pending={directPending} />{!connection.online && <p role="status" className="ux-notice warning">Sem conexão. Reconecte para confirmar recebimentos.</p>}{awaitingConfirmation && <p className="ux-notice warning" role="status">Estamos conferindo este pagamento. Aguarde a consulta antes de iniciar outra cobrança. Se a conexão falhou, repita a confirmação com os mesmos dados. Nenhuma nova cobrança será enviada à maquininha.<button className="ux-button secondary" disabled={cancellationBlocked || command.busy || !connection.online || query.isFetching || query.isError} onClick={() => checkpoint && void sendManual(checkpoint.input, true)}>Consultar ou repetir confirmação</button></p>}{tab && <div className="lb-receive-layout">
    <div className="lb-receive-form" aria-label="Dados do recebimento">
      {payment ? <><PixDetails payment={payment} busy={command.busy} refresh={() => void refresh()} />{payment.state === 'Pending' && ['Pix', 'CreditCard'].includes(payment.method) && <Link className="ux-button secondary" to={`/atendimento/pagamento-online/${tabId}/${payment.id}`}>Consultar ou retomar pagamento online existente</Link>}{payment.state === 'Approved' && <Link className="ux-button primary" to={`/atendimento/comprovante/${tabId}/${payment.id}`}>Ver comprovante</Link>}<button className="ux-button secondary" disabled={formLocked} onClick={() => { setCheckpoint(null); setParams({}); setPortion('all'); setMethod('') }}>Voltar aos valores</button></> : unavailable ? <p className="ux-notice warning">A consulta falhou. Novos recebimentos ficam bloqueados até atualizar a comanda.</p> : tab.state !== 'Open' ? null : tab.payable <= 0 ? <section className="ux-panel">{!directPending.blocked && <BalanceState tab={tab} />}{tab.payments.filter(row => row.state === 'Pending').map(row => <Link key={row.id} className="ux-button secondary" to={`?paymentId=${row.id}`}>Ver Pix de {money(row.amount)}</Link>)}<Link className="ux-button primary" to={hasStaffMenu(user,'bar.tabs')?`/atendimento/comandas/${tabId}`:'/atendimento/receber'}>{hasStaffMenu(user,'bar.tabs')?'Voltar à comanda':'Ver comandas para receber'}</Link></section> : <>
      <section className="ux-panel"><h2>Valor a receber</h2><div className="ux-choice-grid lb-two-choices lb-payment-portions"><button className={`ux-choice ${portion === 'all' ? 'selected' : ''}`} aria-pressed={portion === 'all'} disabled={formLocked} onClick={() => { setPortion('all'); changed() }}>Receber tudo<strong>{money(tab.payable)}</strong></button><button className={`ux-choice ${portion === 'part' ? 'selected' : ''}`} aria-pressed={portion === 'part'} disabled={formLocked} onClick={() => { setPortion('part'); changed() }}>Receber uma parte</button><button className={`ux-choice ${portion === 'split' ? 'selected' : ''}`} aria-pressed={portion === 'split'} disabled={formLocked} onClick={() => { setPortion('split'); changed() }}>Dividir entre pessoas</button></div>{portion === 'split' && <><label className="ux-field">Pessoas que ainda vão pagar<input inputMode="numeric" type="number" min={2} max={100} value={people} disabled={formLocked} onChange={event => { setPeople(event.target.value); changed() }} /></label>{division ? <p>Receber {money(division.first)} desta pessoa. Restarão {money(division.remaining)} para as demais. A divisão usa o saldo disponível; confira novamente após cada pagamento.</p> : <p role="alert">Informe de 2 a 100 pessoas, com pelo menos R$ 0,01 por pessoa.</p>}</>}{portion === 'part' && <label className="ux-field">Valor desta parte (R$)<FormattedInput format="money" value={value} disabled={formLocked} placeholder="0,00" onValueChange={value => { setValue(value); changed() }} /></label>}</section>
      {portion && <section className="ux-panel"><h2>Meio de pagamento</h2><div className="ux-choice-grid lb-payment-methods">{[['Debit', 'Débito na maquininha', 'card'], ['Credit', 'Crédito na maquininha', 'card'], ['PixTerminal', 'Pix na maquininha', 'pix'], ['Cash', 'Dinheiro', 'cash']].map(([code, label, icon]) => <button key={code} className={`ux-choice ${method === code ? 'selected' : ''}`} aria-pressed={method === code} disabled={formLocked} onClick={() => { setMethod(code); changed() }}><Icon name={icon as 'cash'} />{label}</button>)}</div>

        {method && <form className="lb-payment-confirmation" onSubmit={event => { event.preventDefault(); void pay() }}><p className="ux-amount">Receber {money(Number.isFinite(amount) ? amount : 0)}</p><p className="ux-note">{tabTitle(tab)}{tab.responsible && ` · Responsável: ${tab.responsible.name}`}</p>{Number.isFinite(amount) && amount > 0 && amount <= tab.payable && <p>Após a confirmação, faltará pagar <strong>{money(Math.max(0, Math.round((tab.due - amount) * 100) / 100))}</strong>.{tab.pending > 0 && ' Esse saldo inclui pagamentos que ainda aguardam confirmação.'}</p>}{method === 'Cash' && !session && <p className="ux-notice error">{hasStaffMenu(user,'bar.cash') && hasStaffAction(user,'bar.cash') ? <>Abra o Caixa do Bar antes de receber.<Link to="/bar/caixa">Abrir caixa</Link></> : <>Peça à gestão a liberação do seu caixa para receber em dinheiro.</>}</p>}
          {method === 'Cash' && <><label className="ux-field">Dinheiro recebido (R$)<FormattedInput format="money" disabled={formLocked} placeholder={money(Number.isFinite(amount) ? amount : 0)} value={tendered} onValueChange={value => { setTendered(value); changed() }} /></label><p className="ux-note">Deixe vazio para o valor exato. Se recebeu mais, informe para calcular o troco.</p><p className="ux-amount">Troco: {money(Number.isFinite(parseAmount(tendered)) && Number.isFinite(amount) ? Math.max(0, parseAmount(tendered) - amount) : 0)}</p></>}
          {terminal && <><p className="ux-notice warning"><Icon name="card" />Confira na maquininha a aprovação de {money(Number.isFinite(amount) ? amount : 0)}.</p><p className="ux-note">Confirmação informada pelo atendente. O tablet não consulta a aprovação na maquininha.</p><details><summary>Mais detalhes</summary><label className="ux-field">Autorização / NSU (opcional)<input value={authorization} maxLength={100} disabled={formLocked} onChange={event => { setAuthorization(event.target.value); changed() }} /></label></details></>}
          <button className="ux-button primary" disabled={formLocked || (method === 'Cash' && (!session || !Number.isFinite(cashReceived) || cashReceived < amount)) || !Number.isFinite(amount) || amount <= 0 || amount > tab.payable}>{terminal ? `Aprovado na maquininha — receber ${money(Number.isFinite(amount) ? amount : 0)}` : `Recebi ${money(Number.isFinite(cashReceived) ? cashReceived : 0)} — confirmar`}</button>
        </form>}
      </section>}
    </>}
    </div>
    <aside className="lb-receive-account" aria-label="Resumo da comanda">
      <section className="ux-panel lb-receive-summary"><PaymentDestination tab={tab} /><Summary tab={tab} inReview={directPending.blocked} /><TabCustomerIdentification tab={tab} disabled={query.isFetching || query.isError || command.busy || awaitingConfirmation || !connection.online} />{tab.pending > 0 && <p className="ux-notice warning">Há {money(tab.pending)} esperando confirmação. Disponível para nova cobrança: {money(tab.payable)}.</p>}</section>
      <TabSettlement tab={tab} unavailable={unavailable || command.busy || awaitingConfirmation || !connection.online} showDetailsLink={false} showDirectPendingNotice={false} cancellationOnly={tab.state === 'Open' && tab.payable > 0} onCancellationBlockedChange={setCancellationBlocked} />
    </aside>
  </div>}</div></BarFrame>
}

export function ReceiptPage() {
  const { tabId = '', paymentId = '' } = useParams(); const query = useBarData<Tab>(`/tabs/${tabId}`); const tab = query.isError ? undefined : query.data; const payment = tab?.payments.find(row => row.id === paymentId)
  const { user } = useAuth(); const command = useBarCommand(); const intent = useIntent(`refund:${paymentId}`); const [refund, setRefund] = useState(false); const [amount, setAmount] = useState(''); const [reason, setReason] = useState('')
  const directPending = useDirectSalesPending(tabId, user?.id)
  return <BarFrame className="lb-service-receipt"><Header title="Comprovante" back={hasStaffMenu(user,'bar.tabs')?`/atendimento/comandas/${tabId}`:'/atendimento/receber'} /><LoadState query={query} /><Feedback {...command} />{tab && !payment && <p role="status">Conferindo o pagamento específico…<button className="ux-button secondary" onClick={() => void query.refetch()}>Consultar novamente</button></p>}{tab && payment && <section className="ux-panel ux-receipt"><div className="ux-receipt-heading"><Logo showTagline={false} /><h2>{tabTitle(tab)}</h2><PaymentStatus payment={payment} /><p>{tab.name || 'Visitante'}</p><p>{tab.responsible ? `Responsável: ${tab.responsible.name}` : 'Sem responsável vinculado à área do cliente.'}</p></div><p>Número do pagamento: <strong>{payment.id.slice(0, 8).toUpperCase()}</strong></p><p>{dateTime(payment.confirmedAtUtc ?? payment.createdAtUtc)}</p><dl className="ux-summary"><div><dt>{payment.state === 'Approved' ? 'Valor recebido' : 'Valor do pagamento não confirmado'}</dt><dd>{money(payment.amount)}</dd></div><div><dt>Meio</dt><dd>{paymentLabel(payment)}</dd></div>{payment.method === 'Cash' && <><div><dt>Dinheiro entregue</dt><dd>{money(payment.tendered)}</dd></div><div><dt>Troco</dt><dd>{money(payment.change)}</dd></div></>}</dl>{payment.method === 'TerminalManual' && <p className="ux-note">Aprovação declarada pelo atendente na maquininha, sem confirmação bancária automática.</p>}<p className="ux-note">Pagamento por valor. Abaixo, os itens da comanda no momento da consulta.</p>{tab.items.filter(row => ['Accepted', 'Fulfilled'].includes(row.state)).map(row => <div className="ux-list-row" key={row.id}><span>{row.quantity} × {row.name}</span><strong>{money(row.total)}</strong></div>)}<Summary tab={tab} inReview={directPending.blocked} />{payment.refunded > 0 && <p>Estornado: {money(payment.refunded)}</p>}{payment.refundPending > 0 && <p role="status">Estorno aguardando provedor: {money(payment.refundPending)}</p>}<div className="ux-actions ux-no-print">{hasStaffMenu(user,'bar.sell') && hasStaffAction(user,'bar.sell') && <Link className="ux-button primary" to="/atendimento/vender">Nova venda</Link>}<button className="ux-button secondary" onClick={() => window.print()}>Imprimir</button>{hasPermission(user, 'bar:refund:approve') && hasStaffAction(user,'bar.refund') && tab.state !== 'Cancelled' && payment.state === 'Approved' && <button className="ux-button danger" onClick={() => setRefund(!refund)}>Estornar pagamento</button>}</div>{refund && tab.state !== 'Cancelled' && <form className="ux-no-print" onSubmit={async event => { event.preventDefault(); const value = parseAmount(amount); if (!Number.isFinite(value) || value <= 0) { command.setError('Informe um valor válido.'); return } const result = await command.run(() => postBar<TabPayment>(`/tabs/${tabId}/payments/${paymentId}/refund`, { operationId: intent('refund'), amount: value, reason, manualConfirmed: payment?.method === 'TerminalManual' })); if (result.ok) { setRefund(false); intent('refund', true); command.setMessage('Estorno solicitado. Confira o estado no pagamento.') } }}><label className="ux-field">Valor a estornar (R$)<FormattedInput format="money" required value={amount} disabled={command.busy} onValueChange={value => { setAmount(value); intent('refund', true) }} /></label><label className="ux-field">Motivo obrigatório<input required minLength={3} maxLength={500} value={reason} disabled={command.busy} onChange={event => { setReason(event.target.value); intent('refund', true) }} /></label>{['TerminalManual', 'CardManual'].includes(payment.method) && <label className="ux-check"><input type="checkbox" required />Confirmo que a devolução já foi aprovada na maquininha. Este registro não movimenta estoque.</label>}<button className="ux-button danger" disabled={command.busy}>{['TerminalManual', 'CardManual'].includes(payment.method) ? 'Registrar devolução confirmada' : 'Confirmar estorno'}</button></form>}</section>}{tab && payment && <TabSettlement tab={tab} unavailable={command.busy} />}{tab && !payment && <p role="alert">Pagamento não encontrado nesta comanda.</p>}</BarFrame>
}
