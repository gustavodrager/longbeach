import { FormattedInput } from '../../components/FormattedInput'
import { MyCashPage } from '../attendance/CashPage'
import { canManageStaff, hasPermission } from '../auth/access'
import { TerminalReceipts } from '../attendance/TerminalReceipts'
import { useState } from 'react'
import { useAuth } from '../auth/authContext'
import { Disclosure, EditorPanel, useContextSearchParams } from '../../components/managementUi'
import { Notice, QueryNotice, StockNotice, label, money, useAction, useBar, useBarStock } from './BarCore'
import './cash.css'
import { StockPage } from './StockUi'

type Session = { id:string; openedBy:string; responsible:string; register:string; terminal:string; state:string; opening:number; expected:number; createdAtUtc:string }
type Details = { movements:{id:string;kind:string;amount:number;reason:string;createdAtUtc:string}[]; closings:{id:string;expected:number;counted:number;difference:number;reason:string;createdAtUtc:string}[]; pendingPayment:boolean; expected:number; terminalReceipts?:{terminalType:string;amount:number;refunded:number}[] }
const date = (value:string) => new Date(value).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'})
export const cashAmount = (value:string) => /^\d+(?:[.,]\d{1,2})?$/.test(value.trim()) ? Number(value.trim().replace(',','.')) : NaN
const titles:Record<string,string> = {open:'Abrir caixa',supply:'Colocar dinheiro',withdraw:'Retirar dinheiro',expense:'Registrar despesa',close:'Conferir fechamento',reopen:'Reabrir caixa'}
const kinds:Record<string,string> = {Opening:'Fundo inicial',Supply:'Suprimento',Withdraw:'Retirada',Expense:'Despesa',ClosingDifference:'Ajuste de fechamento',Reopen:'Reabertura',Sale:'Venda',Refund:'Estorno de venda',TabPayment:'Pagamento de comanda',TabRefund:'Estorno de comanda'}
function Ledger({id,showTerminal=true}:{id:string;showTerminal?:boolean}) {
  const q=useBar<Details>(`/cash/sessions/${id}/details`)
  return <><QueryNotice query={q}/>{showTerminal&&<TerminalReceipts rows={q.data?.terminalReceipts}/>}{q.data?.closings.map(x=><section key={x.id}><h3>Fechamento · {date(x.createdAtUtc)}</h3><p>Esperado {money(x.expected)} · Contado {money(x.counted)} · Diferença {money(x.difference)}</p><p>{x.reason}</p></section>)}{q.data?.movements.map(x=><div className="cash-ledger" key={x.id}><div><strong>{kinds[x.kind]??label(x.kind)}</strong><p>{x.reason}</p><small>{date(x.createdAtUtc)}</small></div><strong>{money(x.amount)}</strong></div>)}{q.data&&!q.data.movements.length&&<p>Nenhuma movimentação registrada.</p>}</>
}
function CurrentTerminalSummary({id}:{id:string}) {
  // This is the same query key used by Ledger and the closing editor.
  const query=useBar<Details>(`/cash/sessions/${id}/details`)
  const rows=query.data?.terminalReceipts
  return <section className="cash-terminal-summary" aria-label="Resumo da maquininha">
    <QueryNotice query={query}/>
    {!query.isError && rows?.length ? <TerminalReceipts rows={rows}/> : <>
      <h3>Maquininha neste turno</h3>
      {!query.isLoading && !query.isError && <p>{Array.isArray(rows) ? 'Nenhum recebimento vinculado a este caixa. Os recebimentos sem caixa aberto ficam nos relatórios.' : 'Resumo da maquininha indisponível nesta consulta.'}</p>}
    </>}
    {query.isError&&<button className="secondary-link" type="button" onClick={()=>void query.refetch()}>Tentar novamente</button>}
  </section>
}
export function BarCashPage(){
 const {user}=useAuth()
 return hasPermission(user,'bar:supervise')?<SupervisedCash/>:<MyCashPage/>
}
function SupervisedCash(){
  const {user}=useAuth();const [params,setParams]=useContextSearchParams();const history=params.get('secao')==='historico';const setHistory=(value:boolean)=>{const next=new URLSearchParams(params);value?next.set('secao','historico'):next.delete('secao');setParams(next)};const [search,setSearch]=useState('');const [state,setState]=useState('closed');const [page,setPage]=useState(1)
  const q=useBar<{items:Session[];total:number}>(`/cash/history?${new URLSearchParams({search,state,page:String(page)})}`,history)
  const own=useBar<(Session & {registerId:string})[]>('/cash/sessions');const stock=useBarStock()
  const [editing,setEditing]=useState<{kind:string;session?:Session}|null>(null)
  const current=useBar<Session|null>('/cash/current');const ownOpen=!!current.data?.id
  return <StockPage title="Caixa do Bar"><div className="bar-page-actions"><button className="primary-button" disabled={own.isLoading||own.isError||current.isLoading||current.isError||ownOpen} onClick={()=>setEditing({kind:'open'})}>Abrir caixa</button>{ownOpen&&<span>Caixa aberto · Responsável: {current.data?.responsible}</span>}</div>
    <div className="bar-page-actions" role="group" aria-label="Consulta do caixa"><button aria-pressed={!history} onClick={()=>setHistory(false)}>Turno atual</button><button aria-pressed={history} onClick={()=>setHistory(true)}>Histórico</button></div>
    {history&&<div className="cash-filters"><label className="bar-field">Buscar responsável<input type="search" value={search} onChange={e=>{setSearch(e.target.value);setPage(1)}}/></label><label className="bar-field">Situação<select value={state} onChange={e=>{setState(e.target.value);setPage(1)}}><option value="open">Abertos e reabertos</option><option value="closed">Histórico de fechados</option><option value="">Todos · abertos primeiro</option></select></label></div>}{history&&<QueryNotice query={q}/>}<QueryNotice query={own}/><QueryNotice query={current}/>
    {(history?q.data?.items:current.data?[current.data]:[])?.map(s=><section className={`operation-card cash-card${history?'':' cash-current'}`} key={s.id}>
      <div className="cash-session-overview">
        <section className="cash-physical-summary" aria-label="Dinheiro físico">
          <header><div><h2>{s.register} · {label(s.state)}</h2><p>{s.responsible} · {s.terminal}</p><small>Aberto em {date(s.createdAtUtc)}</small></div><span className="cash-money-label">Dinheiro físico</span></header>
          <dl className="cash-money-values"><div><dt>Fundo inicial</dt><dd>{money(s.opening)}</dd></div><div className="cash-expected-value"><dt>Dinheiro esperado</dt><dd>{money(s.expected)}</dd></div></dl>
          <div className="cash-actions">{s.state!=='Closed'?<>{(s.openedBy===user?.id||canManageStaff(user))&&['supply','withdraw','expense'].map(kind=><button key={kind} onClick={()=>setEditing({kind,session:s})}>{titles[kind]}</button>)}<button onClick={()=>setEditing({kind:'close',session:s})}>Fechar caixa</button></>:<button onClick={()=>setEditing({kind:'reopen',session:s})}>Reabrir caixa</button>}</div>
        </section>
        {!history&&<CurrentTerminalSummary id={s.id}/>}
      </div>
      <Disclosure title="Movimentações e fechamentos" lazy><Ledger id={s.id} showTerminal={history}/></Disclosure>
    </section>)}
    {history&&q.data&&!q.data.total&&<p>Nenhum turno nesta seleção. Ajuste a busca ou a situação.</p>}{history&&q.data&&q.data.total>20&&<nav className="cash-actions" aria-label="Páginas dos turnos"><button disabled={page===1} onClick={()=>setPage(page-1)}>Anterior</button><span>Página {page} de {Math.ceil(q.data.total/20)}</span><button disabled={page*20>=q.data.total} onClick={()=>setPage(page+1)}>Próxima</button></nav>}
    {editing&&<CashEditor key={`${editing.kind}:${editing.session?.id}`} kind={editing.kind} session={editing.session} stock={stock} onClose={()=>setEditing(null)}/>}
  </StockPage>
}
function CashEditor({kind,session,stock,onClose}:{kind:string;session?:Session;stock:ReturnType<typeof useBarStock>;onClose:()=>void}){
 const {user}=useAuth();const a=useAction();const [value,setValue]=useState('');const [reason,setReason]=useState('');const [dirty,setDirty]=useState(false);const [done,setDone]=useState(false);const [receipt,setReceipt]=useState<{expected:number;counted?:number;difference?:number}|null>(null)
 const details=useBar<Details>(`/cash/sessions/${session?.id}/details`,kind==='close');const amount=cashAmount(value);const expected=kind==='close'?(details.data?.expected??session?.expected??0):(session?.expected??0);const difference=session?Math.round((amount-expected)*100)/100:0
 const needsReason=kind==='reopen'||['supply','withdraw','expense'].includes(kind)||(kind==='close'&&(difference!==0||session?.openedBy!==user?.id))
 const invalid=kind!=='reopen'&&(!Number.isFinite(amount)||amount<0||(['supply','withdraw','expense'].includes(kind)&&amount===0)||(['withdraw','expense'].includes(kind)&&amount>(session?.expected??0)))
 const blocked=kind==='close'&&(details.isFetching||details.isLoading||details.isError||details.data?.pendingPayment)
 return <EditorPanel title={titles[kind]} onClose={onClose} busy={a.busy} hasUnsavedChanges={dirty&&!done} className="cash-editor stock-clean"><Notice action={a}/>{done?<div><p>Concluído. Os dados do caixa foram atualizados.</p>{receipt&&<p>{kind==='close'?'Esperado no fechamento':'Saldo confirmado'}: <strong>{money(receipt.expected)}</strong>{receipt.counted!==undefined&&<> · Contado: {money(receipt.counted)} · Diferença: {money(receipt.difference??0)}</>}</p>}<button onClick={onClose}>Voltar ao caixa</button></div>:<form className="bar-form" onChange={()=>setDirty(true)} onSubmit={async e=>{e.preventDefault();if(invalid||blocked||a.busy)return;const operationId=crypto.randomUUID();let body:unknown;let path='/cash/sessions'
 if(kind==='open'){body={locationId:stock.location?.id,terminal:'Atendimento',opening:amount,operationId}}
 else {path+=`/${session!.id}/${kind}`;body=kind==='close'?{counted:amount,reason,operationId,expected}:kind==='reopen'?{reason,operationId}:{amount,reason,operationId}}
 const result=await a.run<{expected?:number;counted?:number;difference?:number}>(path,body);if(result!==undefined){if(result&&typeof result.expected==='number')setReceipt({...result,expected:result.expected});setDone(true);setDirty(false)}
 }}><fieldset disabled={a.busy} className="cash-fields">
 {session&&<p><strong>{session.register}</strong> · {session.responsible}</p>}
 {kind==='open'&&<><p>Caixa do Bar · Responsável: {user?.name}</p><StockNotice stock={stock}/></>}
 {kind==='close'&&<><QueryNotice query={details}/><TerminalReceipts rows={details.data?.terminalReceipts}/><p>Conte somente o dinheiro físico. Pix e cartão não entram nesta contagem.</p><p>Esperado: <strong>{money(expected)}</strong></p><button type="button" className="secondary-link" onClick={()=>void details.refetch()} disabled={details.isFetching}>Atualizar saldo</button>{details.data?.pendingPayment&&<p role="alert">Há pagamento pendente. Confira a cobrança antes de fechar este caixa.</p>}</>}
 {kind!=='reopen'&&<label className="bar-field">{kind==='open'?'Fundo inicial (R$)':kind==='close'?'Dinheiro contado (R$)':'Valor (R$)'}<FormattedInput format="money" autoFocus required value={value} onValueChange={setValue} placeholder="R$ 0,00"/></label>}
 {value&&invalid&&<p role="alert">Informe um valor válido com até duas casas decimais{['withdraw','expense'].includes(kind)?', sem ultrapassar o saldo disponível':''}.</p>}
 {session&&Number.isFinite(amount)&&kind!=='reopen'&&<p aria-live="polite">{kind==='close'?'Diferença':'Saldo após movimento'}: <strong>{money(kind==='close'?difference:session.expected+(kind==='supply'?amount:-amount))}</strong></p>}
 {kind!=='open'&&<label className="bar-field">{needsReason?'Motivo obrigatório':'Observação (opcional)'}<input required={needsReason} minLength={needsReason?3:undefined} maxLength={500} value={reason} onChange={e=>setReason(e.target.value)}/></label>}
 {kind==='close'&&Number.isFinite(amount)&&difference!==0&&<p>A confirmação autoriza o ajuste de {money(difference)} no caixa.</p>}
 {kind==='reopen'&&<p>Informe o motivo. A reabertura será bloqueada se o responsável já tiver outro caixa aberto.</p>}
 <footer className="cash-footer"><button disabled={a.busy||invalid||!!blocked||(kind==='open'&&(!stock.ready))}>{a.busy?'Salvando…':kind==='open'?'Abrir caixa':kind==='close'?'Confirmar fechamento':'Confirmar'}</button><button type="button" className="secondary-link" disabled={a.busy} onClick={onClose}>Cancelar</button></footer></fieldset>
 </form>}</EditorPanel>
}
