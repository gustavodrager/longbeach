import { render,screen,within,waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import {QueryClient,QueryClientProvider} from '@tanstack/react-query'
import {MemoryRouter} from 'react-router-dom'
import {AuthContext} from '../auth/authContext'
import type {AuthUser} from '../auth/types'
import {BarCashPage,cashAmount} from './CashPage'
const session={id:'a',openedBy:'owner',responsible:'Pessoa teste',register:'Balcão',terminal:'Manhã',state:'Open',opening:100,expected:125,createdAtUtc:'2026-10-19T12:00:00Z'}
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json'}})
function setup(pending=false, empty=false, terminal?:{rows?:{terminalType:string;amount:number;refunded:number}[];fail?:boolean}, viewer:Partial<AuthUser>={}){
 const api=vi.spyOn(globalThis,'fetch').mockImplementation(async(url,init)=>{
  if(init?.method==='POST')return json({id:'saved'})
  const p=String(url);if(p.includes('/cash/history'))return json({items:[session,{...session,id:'b',openedBy:'other',responsible:'Outra pessoa'}],total:2})
  if(p.endsWith('/details'))return terminal?.fail?json({detail:'Falha ao consultar a maquininha.'},503):json({movements:[],closings:[],pendingPayment:pending,...(terminal?.rows!==undefined?{terminalReceipts:terminal.rows}:{})})
  if(p.endsWith('/cash/current'))return json(empty?null:session);if(p.endsWith('/cash/sessions'))return json([session]);if(p.endsWith('/cash/registers'))return json([{id:'reg',name:'Balcão'}]);if(p.endsWith('/locations'))return json([{id:'bar',name:'Bar'}]);return json([])
 });
 const user:AuthUser={id:'owner',name:'Gestão',email:'test@example.invalid',roles:['Manager'],permissions:['bar:supervise','bar:cash:operate'],...viewer}
 render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><MemoryRouter><AuthContext.Provider value={{user,isBootstrapping:false,signIn:async()=>{},signInWithGoogle:async()=>{},signOut:async()=>{},changePassword:async()=>{},completeFirstAccessWithGoogle:async()=>{}}}><BarCashPage/></AuthContext.Provider></MemoryRouter></QueryClientProvider>);return api
}
afterEach(()=>vi.restoreAllMocks())
it('aceita moeda explícita, sem transformar vazio em zero',()=>{expect(cashAmount('')).toBeNaN();expect(cashAmount('1,25')).toBe(1.25);expect(cashAmount('0')).toBe(0);expect(cashAmount('1.234')).toBeNaN();expect(cashAmount('-1')).toBeNaN()})
it('oferece movimentos somente no próprio caixa e impede outra abertura',async()=>{setup();expect(await screen.findByRole('button',{name:'Colocar dinheiro'})).toBeEnabled();expect(screen.getAllByRole('button',{name:'Retirar dinheiro'})).toHaveLength(1);expect(screen.getByRole('button',{name:'Abrir caixa'})).toBeDisabled()})
it('deixa o dono movimentar o caixa aberto por outra pessoa, mas não os demais gestores',async()=>{
 setup(false,false,undefined,{id:'another',canManageStaff:false});await screen.findByText('Pessoa teste · Manhã')
 expect(screen.queryByRole('button',{name:'Retirar dinheiro'})).not.toBeInTheDocument()
})
it('mostra ao dono os movimentos do caixa de outra pessoa',async()=>{
 const api=setup(false,false,undefined,{id:'another',canManageStaff:true});const u=userEvent.setup()
 await screen.findByText('Pessoa teste · Manhã')
 await u.click(screen.getByRole('button',{name:'Retirar dinheiro'}));const d=within(screen.getByRole('dialog'))
 await u.type(d.getByLabelText('Valor (R$)'),'10');await u.type(d.getByLabelText('Motivo obrigatório'),'Pagamento');await u.click(d.getByRole('button',{name:'Confirmar'}))
 await d.findByText('Concluído. Os dados do caixa foram atualizados.')
 expect(api.mock.calls.some(([url,i])=>String(url).endsWith('/cash/sessions/a/withdraw')&&i?.method==='POST')).toBe(true)
})
it('preserva valor e chave de operação após falha',async()=>{const api=setup();const u=userEvent.setup();await u.click(await screen.findByRole('button',{name:'Colocar dinheiro'}));const d=within(screen.getByRole('dialog'));await u.type(d.getByLabelText('Valor (R$)'),'2,50');await u.type(d.getByLabelText('Motivo obrigatório'),'Troco');api.mockImplementationOnce(async()=>json({title:'Falha temporária'},500));await u.click(d.getByRole('button',{name:'Confirmar'}));await d.findByRole('alert');expect(d.getByLabelText('Valor (R$)')).toHaveValue('R$ 2,50');await u.click(d.getByRole('button',{name:'Confirmar'}));await d.findByText('Concluído. Os dados do caixa foram atualizados.');const writes=api.mock.calls.filter(([,i])=>i?.method==='POST').map(([,i])=>JSON.parse(String(i?.body)));expect(writes).toHaveLength(2);expect(writes[0].operationId).toBe(writes[1].operationId);expect(writes[1].amount).toBe(2.5)})
it('exibe diferença antes do fechamento e exige motivo',async()=>{setup();const u=userEvent.setup();await screen.findByText('Pessoa teste · Manhã');await u.click(screen.getAllByRole('button',{name:'Fechar caixa'})[0]);const d=within(screen.getByRole('dialog'));await u.type(d.getByLabelText('Dinheiro contado (R$)'),'120');expect(await d.findByText(/A confirmação autoriza/)).toHaveTextContent('-R$');expect(d.getByLabelText('Motivo obrigatório')).toBeRequired()})
it('bloqueia fechamento com pagamento pendente',async()=>{setup(true);const u=userEvent.setup();await screen.findByText('Pessoa teste · Manhã');await u.click(screen.getAllByRole('button',{name:'Fechar caixa'})[0]);const d=within(screen.getByRole('dialog'));await d.findByText(/Há pagamento pendente/);await u.type(d.getByLabelText('Dinheiro contado (R$)'),'125');await waitFor(()=>expect(d.getByRole('button',{name:'Confirmar fechamento'})).toBeDisabled())})
it('bloqueia edição e duplicação durante gravação lenta',async()=>{const api=setup();const u=userEvent.setup();await u.click(await screen.findByRole('button',{name:'Retirar dinheiro'}));const d=within(screen.getByRole('dialog'));await u.type(d.getByLabelText('Valor (R$)'),'10');await u.type(d.getByLabelText('Motivo obrigatório'),'Retirada');let finish!:(v:Response)=>void;api.mockImplementationOnce(()=>new Promise<Response>(resolve=>{finish=resolve}));await u.click(d.getByRole('button',{name:'Confirmar'}));await waitFor(()=>expect(d.getByLabelText('Valor (R$)')).toBeDisabled());expect(d.getByRole('button',{name:'Salvando…'})).toBeDisabled();expect(api.mock.calls.filter(([,i])=>i?.method==='POST')).toHaveLength(1);finish(json({id:'a',expected:115}));await d.findByText('Concluído. Os dados do caixa foram atualizados.');expect(d.getByText('R$ 115,00')).toBeInTheDocument()})
it('envia o saldo conferido para impedir fechamento sobre saldo alterado',async()=>{const api=setup();const u=userEvent.setup();await screen.findByText('Pessoa teste · Manhã');await u.click(screen.getAllByRole('button',{name:'Fechar caixa'})[0]);const d=within(screen.getByRole('dialog'));await u.type(d.getByLabelText('Dinheiro contado (R$)'),'125');await u.click(d.getByRole('button',{name:'Confirmar fechamento'}));await d.findByText('Concluído. Os dados do caixa foram atualizados.');const write=api.mock.calls.find(([url,i])=>String(url).endsWith('/close')&&i?.method==='POST');expect(JSON.parse(String(write?.[1]?.body))).toMatchObject({counted:125,expected:125})})

it('abre sem cadastro ou seleção de caixa e envia somente o turno',async()=>{const api=setup(false,true);const u=userEvent.setup();await waitFor(()=>expect(screen.getByRole('button',{name:'Abrir caixa'})).toBeEnabled());expect(screen.queryByText('Configurar caixas físicos')).not.toBeInTheDocument();await u.click(screen.getByRole('button',{name:'Abrir caixa'}));const d=within(screen.getByRole('dialog'));expect(d.queryByRole('combobox')).not.toBeInTheDocument();await u.type(d.getByLabelText('Fundo inicial (R$)'),'0');await u.click(d.getByRole('button',{name:'Abrir caixa'}));await d.findByText('Concluído. Os dados do caixa foram atualizados.');const write=api.mock.calls.find(([url,i])=>String(url).endsWith('/cash/sessions')&&i?.method==='POST');expect(JSON.parse(String(write?.[1]?.body))).toMatchObject({opening:0,terminal:'Atendimento',locationId:'bar'});expect(JSON.parse(String(write?.[1]?.body))).not.toHaveProperty('registerId')})

it('abre no turno atual e só consulta fechamentos ao entrar no histórico',async()=>{
 const api=setup();const u=userEvent.setup();await screen.findByText('Pessoa teste · Manhã');
 expect(screen.queryByLabelText('Buscar responsável')).not.toBeInTheDocument();
 expect(api.mock.calls.some(([url])=>String(url).includes('/cash/history'))).toBe(false);
 await u.click(screen.getByRole('button',{name:'Histórico'}));
 expect(await screen.findByLabelText('Buscar responsável')).toBeInTheDocument();
 await waitFor(()=>expect(api.mock.calls.some(([url])=>String(url).includes('/cash/history')&&String(url).includes('state=closed'))).toBe(true));
})


it('separa dinheiro físico e maquininha no turno atual sem somar recebimentos manuais ao caixa',async()=>{
 const api=setup(false,false,{rows:[{terminalType:'Credit',amount:120,refunded:20}]});
 const physical=within(await screen.findByRole('region',{name:'Dinheiro físico'}));
 expect(physical.getByText('R$ 125,00')).toBeVisible();
 expect(physical.getByText('Fundo inicial')).toBeVisible();
 const terminal=within(screen.getByRole('region',{name:'Resumo da maquininha'}));
 expect(await terminal.findByText(/Crédito: R\$ 120,00/)).toHaveTextContent('após devoluções R$ 100,00');
 expect(terminal.getByText(/Confirmações manuais, separadas do dinheiro físico/)).toBeVisible();
 expect(api.mock.calls.some(([url])=>String(url).endsWith('/cash/sessions/a/details'))).toBe(true);
 expect(api.mock.calls.some(([,init])=>init?.method==='POST')).toBe(false);
})

it('resposta sem totais da maquininha informa indisponibilidade em vez de nenhum recebimento',async()=>{
 setup();
 const terminal=within(await screen.findByRole('region',{name:'Resumo da maquininha'}));
 expect(await terminal.findByText('Resumo da maquininha indisponível nesta consulta.')).toBeVisible();
 expect(terminal.queryByText(/Nenhum recebimento/)).not.toBeInTheDocument();
})

it('resposta vazia confirmada da maquininha distingue recebimentos fora do caixa',async()=>{
 setup(false,false,{rows:[]});
 expect(await screen.findByText('Nenhum recebimento vinculado a este caixa. Os recebimentos sem caixa aberto ficam nos relatórios.')).toBeVisible();
 expect(screen.queryByText('Resumo da maquininha indisponível nesta consulta.')).not.toBeInTheDocument();
})

it('falha na leitura da maquininha permite repetir a consulta sem afirmar saldo zero',async()=>{
 setup(false,false,{fail:true});
 const terminal=within(await screen.findByRole('region',{name:'Resumo da maquininha'}));
 expect(await terminal.findByRole('alert')).toHaveTextContent('Falha ao consultar a maquininha.');
 expect(terminal.getByRole('button',{name:'Tentar novamente'})).toBeEnabled();
 expect(terminal.queryByText(/Nenhum recebimento/)).not.toBeInTheDocument();
 expect(screen.getByRole('button',{name:'Colocar dinheiro'})).toBeEnabled();
})
