import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { MonthlyControlPage, controlTotals, draftFromMonth, type MonthlyControl } from './MonthlyControlPage'
const auth = vi.hoisted(() => ({ roles: ['Manager'] }))
vi.mock('../auth/authContext', () => ({ useAuth: () => ({ user: { id: 'owner-test', roles: auth.roles } }) }))
const control: MonthlyControl = { month:'2026-09',version:3,notes:'Referência anterior, sem pagamento presumido',lines:[
  { id:'11111111-1111-1111-1111-111111111111',label:'Receita teste',direction:'Receita',category:'Operação',costCenter:'Arena',amountCents:10000,basis:'Informado',source:'Controle de teste',sourceMonth:'2026-09' },
  { id:'22222222-2222-2222-2222-222222222222',label:'Energia teste',direction:'Despesa',category:'Fixa',costCenter:'Arena',amountCents:14000,basis:'Estimado',source:'Mês de referência',sourceMonth:'2026-08' },
] }
function wrap(path = "/"){ return render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><MemoryRouter initialEntries={[path]}><MonthlyControlPage /></MemoryRouter></QueryClientProvider>) }
afterEach(()=>{vi.useRealTimers();vi.restoreAllMocks();auth.roles=['Manager']})
it('separa estimativas, conserva déficit e bloqueia consulta de equipe',async()=>{
  expect(controlTotals(control.lines)).toEqual({income:10000,expense:14000,result:-4000,estimated:14000,hasEstimates:true})
  const fetch=vi.spyOn(globalThis,'fetch').mockResolvedValue(new Response(JSON.stringify({month:'2026-09',months:['2026-09'],control})))
  const view=wrap();expect(await screen.findByText('-R$ 40,00')).toBeInTheDocument();expect(screen.getByText(/Estimativa · agosto/)).toBeInTheDocument()
  view.unmount();fetch.mockClear();auth.roles=['Operations'];wrap();expect(fetch).not.toHaveBeenCalled();expect(screen.getByRole('alert')).toHaveTextContent('gestão')
})
it('envia revisão com a versão original e mantém o formulário quando outra pessoa já editou',async()=>{
  const fetch=vi.spyOn(globalThis,'fetch').mockImplementation(async (_input,init)=>init?.method==='PUT'?new Response(JSON.stringify({message:'Este controle mudou. Atualize a página.'}),{status:409}):new Response(JSON.stringify({month:'2026-09',months:['2026-09'],control})))
  const user=userEvent.setup();wrap();await user.click(await screen.findByRole('button',{name:'Editar Energia teste'}))
  const amount=screen.getByLabelText('Valor (R$)');await user.clear(amount);await user.type(amount,'1.234,56');await user.click(screen.getByRole('button',{name:'Salvar valor'}))
  expect(await screen.findByRole('alert')).toHaveTextContent('Este controle mudou')
  await waitFor(()=>expect(fetch.mock.calls.some(([,init])=>init?.method==='PUT')).toBe(true))
  const input=JSON.parse(String(fetch.mock.calls.find(([,init])=>init?.method==='PUT')![1]!.body));expect(input.version).toBe(3);expect(input.lines[1].amountCents).toBe(123456)
  expect(screen.getByLabelText('Valor (R$)')).toHaveValue('R$ 1.234,56')
})

it('restaura a edição ao abrir um link direto',async()=>{
  vi.spyOn(globalThis,'fetch').mockResolvedValue(new Response(JSON.stringify({month:'2026-09',months:['2026-09'],control})))
  wrap('/financeiro/controle-mensal?month=2026-09&acao=editar&registro=22222222-2222-2222-2222-222222222222')
  expect(await screen.findByLabelText('Valor (R$)')).toHaveValue('R$ 140,00')
})

it('filtra despesas pela URL, preserva total do mês e mantém o grupo depois da edição',async()=>{
  let saved: MonthlyControl = structuredClone(control)
  saved.lines[1].basis='Informado'
  saved.lines.push({...saved.lines[1],id:'33333333-3333-3333-3333-333333333333',label:'Compra teste',category:'Variável',amountCents:2500})
  const fetch=vi.spyOn(globalThis,'fetch').mockImplementation(async (_input,init)=>{
    if(init?.method==='PUT') saved={...saved,...JSON.parse(String(init.body)),version:saved.version+1}
    return new Response(JSON.stringify(init?.method==='PUT'?saved:{month:'2026-09',months:['2026-09'],control:saved}))
  })
  const user=userEvent.setup();wrap('/financeiro/controle-mensal?month=2026-09&grupo=variaveis')
  expect(await screen.findByRole('button',{name:'Editar Compra teste'})).toBeInTheDocument()
  expect(screen.queryByRole('button',{name:'Editar Energia teste'})).not.toBeInTheDocument()
  expect(screen.getByText('R$ 165,00')).toBeInTheDocument()
  expect(screen.queryByText(/Valores estimados ficam/)).not.toBeInTheDocument()
  await user.click(screen.getByRole('button',{name:'Editar Compra teste'}))
  await user.selectOptions(screen.getByLabelText('Área'),'Bar')
  await user.click(screen.getByRole('button',{name:'Salvar valor'}))
  await screen.findByText('Controle atualizado.')
  expect(screen.getByRole('link',{name: /Despesas variáveis/})).toHaveAttribute('aria-current','page')
  expect(screen.queryByRole('button',{name:'Editar Energia teste'})).not.toBeInTheDocument()
  const payload=JSON.parse(String(fetch.mock.calls.find(([,init])=>init?.method==='PUT')![1]!.body))
  expect(payload.lines).toHaveLength(3)
  expect(payload.lines.map((line:{amountCents:number})=>line.amountCents)).toEqual([10000,14000,2500])
  await user.click(screen.getByRole('link',{name: /Despesas fixas/}))
  expect(await screen.findByRole('button',{name:'Editar Energia teste'})).toBeInTheDocument()
  expect(screen.queryByRole('button',{name:'Editar Compra teste'})).not.toBeInTheDocument()
})
it('mostra grupo vazio e inicia novo valor com a classificação selecionada',async()=>{
  vi.spyOn(globalThis,'fetch').mockResolvedValue(new Response(JSON.stringify({month:'2026-09',months:['2026-09'],control})))
  const user=userEvent.setup();wrap('/financeiro/controle-mensal?month=2026-09&grupo=parcelas')
  expect(await screen.findByText('Nenhum registro neste grupo para setembro de 2026.')).toBeInTheDocument()
  await user.click(screen.getByRole('button',{name:'Adicionar valor'}))
  expect(await screen.findByLabelText('Tipo')).toHaveValue('Parcela')
})

it('revisa unidade e filtra linhas sem alterar o total mensal nem ratear despesas',async()=>{
  let saved:MonthlyControl=structuredClone(control)
  const fetch=vi.spyOn(globalThis,'fetch').mockImplementation(async (_input,init)=>{
    if(init?.method==='PUT')saved={...saved,...JSON.parse(String(init.body)),version:saved.version+1}
    return new Response(JSON.stringify(init?.method==='PUT'?saved:{month:'2026-09',months:['2026-09'],control:saved}))
  })
  const user=userEvent.setup();wrap()
  await user.click(await screen.findByRole('button',{name:'Editar Energia teste'}))
  await user.selectOptions(screen.getByLabelText('Unidade de negócio / destinação'),'shared')
  await user.click(screen.getByRole('button',{name:'Salvar valor'}))
  await screen.findByText('Controle atualizado.')
  const input=JSON.parse(String(fetch.mock.calls.find(([,init])=>init?.method==='PUT')![1]!.body))
  expect(input.lines[1]).toMatchObject({allocationScope:'Shared',businessUnitId:null,amountCents:14000})
  await user.selectOptions(await screen.findByLabelText('Unidade / destinação'),'shared')
  expect(screen.getByRole('button',{name:'Editar Energia teste'})).toBeInTheDocument()
  expect(screen.queryByRole('button',{name:'Editar Receita teste'})).not.toBeInTheDocument()
  expect(screen.getByText('-R$ 40,00')).toBeInTheDocument()
})

// Fictitious previous month with a unit classification and an estimate that already had an older reference.
const previous:MonthlyControl={...control,lines:[
  {...control.lines[0],allocationScope:'Shared',businessUnitId:null,source:'x'.repeat(1500)},
  control.lines[1],
]}
function server(initial:Record<string,MonthlyControl>){
  const saved:Record<string,MonthlyControl>={...initial}
  const fetch=vi.spyOn(globalThis,'fetch').mockImplementation(async (input,init)=>{
    const url=new URL(String(input),'http://test.local')
    if(init?.method==='PUT'){
      const month=url.pathname.split('/').at(-1)!;const body=JSON.parse(String(init.body))
      saved[month]={month,...body,version:body.version+1}
      return new Response(JSON.stringify(saved[month]))
    }
    const months=Object.keys(saved).sort().reverse();const month=url.searchParams.get('month')??months[0]
    return new Response(JSON.stringify({month,months,control:saved[month]??null}))
  })
  const puts=()=>fetch.mock.calls.filter(([,init])=>init?.method==='PUT').map(([url,init])=>({url:String(url),body:JSON.parse(String(init!.body))}))
  return {puts}
}
function december(){vi.useFakeTimers({toFake:['Date']});vi.setSystemTime(new Date('2026-12-03T15:00:00Z'))}

it('copia o mês anterior como estimativa, com identificadores novos e sem perder a classificação',()=>{
  const draft=draftFromMonth(previous,'2026-12')
  expect(draft).toMatchObject({month:'2026-12',version:0})
  expect(draft.lines.map(line=>line.basis)).toEqual(['Estimado','Estimado'])
  expect(draft.lines.map(line=>line.sourceMonth)).toEqual(['2026-09','2026-08'])
  expect(draft.lines.map(line=>line.amountCents)).toEqual([10000,14000])
  expect(new Set([...draft.lines,...previous.lines].map(line=>line.id)).size).toBe(4)
  expect(draft.lines[0]).toMatchObject({allocationScope:'Shared',businessUnitId:null})
  expect(draft.lines.every(line=>line.source.startsWith('Copiado de setembro de 2026 · ')&&line.source.length<=1500)).toBe(true)
  expect(draftFromMonth(draft,'2027-01').lines[1].source).toBe('Copiado de dezembro de 2026 · Mês de referência')
})

it('abre o mês atual a partir do último registrado somente depois da conferência',async()=>{
  december();const {puts}=server({'2026-09':previous});const user=userEvent.setup();wrap()
  await user.click(await screen.findByRole('button',{name:'Abrir dezembro de 2026'}))
  expect(await screen.findByText(/Copiados de setembro de 2026 como estimativas/)).toBeInTheDocument()
  expect(puts()).toHaveLength(0)
  await user.click(screen.getByRole('button',{name:'Salvar controle mensal'}))
  await screen.findByText('Controle atualizado.')
  expect(puts()).toHaveLength(1)
  expect(puts()[0].url).toContain('/monthly-controls/2026-12')
  expect(puts()[0].body.version).toBe(0)
  expect(await screen.findByText(/Valores a confirmar: 2 de 2/)).toBeInTheDocument()
  expect(screen.queryByRole('button',{name:/^Abrir /})).not.toBeInTheDocument()
})

it('não oferece abrir mês já registrado nem mês sem referência anterior',async()=>{
  december();server({'2026-09':control,'2026-12':{...control,month:'2026-12'}});const view=wrap()
  expect(await screen.findByRole('button',{name:'Editar Energia teste'})).toBeInTheDocument()
  expect(screen.queryByRole('button',{name:/^Abrir /})).not.toBeInTheDocument()
  view.unmount();wrap('/financeiro/controle-mensal?month=2026-08')
  expect(await screen.findByText('Nenhum controle registrado nesta competência.')).toBeInTheDocument()
  expect(screen.queryByRole('button',{name:/^Abrir /})).not.toBeInTheDocument()
})

it('confirma uma estimativa sem alterar o valor nem as outras linhas',async()=>{
  const {puts}=server({'2026-09':control});const user=userEvent.setup();wrap()
  await user.click(await screen.findByRole('button',{name:'Confirmar Energia teste'}))
  await screen.findByText('Controle atualizado.')
  expect(puts()[0].body.version).toBe(3)
  expect(puts()[0].body.lines[0]).toEqual(control.lines[0])
  expect(puts()[0].body.lines[1]).toMatchObject({basis:'Informado',sourceMonth:'2026-09',amountCents:14000,source:'Confirmado para setembro de 2026 · Mês de referência'})
  expect(screen.queryByRole('button',{name:'Confirmar Energia teste'})).not.toBeInTheDocument()
})

it('exclui um valor do mês somente com confirmação na tela, sem diálogo do navegador',async()=>{
  const extra={...control.lines[1],id:'33333333-3333-3333-3333-333333333333',label:'Acerto teste',category:'Acerto' as const}
  const {puts}=server({'2026-09':{...control,lines:[...control.lines,extra]}});const user=userEvent.setup();wrap()
  const ask=vi.spyOn(window,'confirm')
  await user.click(await screen.findByRole('button',{name:'Editar Acerto teste'}))
  await user.click(screen.getByRole('button',{name:'Excluir deste mês'}))
  expect(await screen.findByText('Excluir valor?')).toBeInTheDocument()
  expect(puts()).toHaveLength(0)
  await user.click(screen.getAllByRole('button',{name:'Cancelar'}).at(-1)!)
  expect(screen.queryByText('Excluir valor?')).not.toBeInTheDocument()
  expect(puts()).toHaveLength(0)
  await user.click(screen.getByRole('button',{name:'Excluir deste mês'}))
  await user.click(await screen.findByRole('button',{name:'Excluir valor'}))
  await screen.findByText('Controle atualizado.')
  expect(ask).not.toHaveBeenCalled()
  expect(puts()[0].body.lines.map((line:{label:string})=>line.label)).toEqual(['Receita teste','Energia teste'])
})
it('ao trocar o movimento para Receita, a categoria volta para Operação',async()=>{
  vi.spyOn(globalThis,'fetch').mockResolvedValue(new Response(JSON.stringify({month:'2026-09',months:['2026-09'],control})))
  const user=userEvent.setup();wrap()
  await user.click(await screen.findByRole('button',{name:'Editar Energia teste'}))
  expect(screen.getByLabelText('Tipo')).toHaveValue('Fixa')
  await user.selectOptions(screen.getByLabelText('Movimento'),'Receita')
  expect(screen.getByLabelText('Tipo')).toHaveValue('Operação')
  await user.selectOptions(screen.getByLabelText('Movimento'),'Despesa')
  expect(screen.getByLabelText('Tipo')).toHaveValue('Operação')
})
it('ignora competência inválida na URL, consulta o mês mais recente e avisa',async()=>{
  const fetch=vi.spyOn(globalThis,'fetch').mockResolvedValue(new Response(JSON.stringify({month:'2026-09',months:['2026-09'],control})))
  wrap('/financeiro/controle-mensal?month=setembro')
  expect(await screen.findByText(/não é válida; use o formato AAAA-MM/)).toBeInTheDocument()
  expect(await screen.findByRole('button',{name:'Editar Energia teste'})).toBeInTheDocument()
  expect(fetch.mock.calls.every(([url])=>!String(url).includes('month='))).toBe(true)
})
it('não consulta a API enquanto a competência digitada está incompleta',async()=>{
  const fetch=vi.spyOn(globalThis,'fetch').mockResolvedValue(new Response(JSON.stringify({month:'2026-09',months:['2026-09'],control})))
  wrap()
  const field=await screen.findByLabelText('Competência');await screen.findByRole('button',{name:'Editar Energia teste'})
  const before=fetch.mock.calls.length
  field.setAttribute('type','text') // Safari desktop has no month picker and falls back to free text
  fireEvent.change(field,{target:{value:'2026-1'}})
  expect(await screen.findByText(/Informe a competência como AAAA-MM/)).toBeInTheDocument()
  expect(fetch.mock.calls.length).toBe(before)
  fireEvent.change(field,{target:{value:'2026-10'}})
  await waitFor(()=>expect(fetch.mock.calls.some(([url])=>String(url).includes('month=2026-10'))).toBe(true))
  expect(screen.queryByText(/Informe a competência como AAAA-MM/)).not.toBeInTheDocument()
})
it('avisa quando o link de edição aponta para um valor que não existe mais',async()=>{
  vi.spyOn(globalThis,'fetch').mockResolvedValue(new Response(JSON.stringify({month:'2026-09',months:['2026-09'],control})))
  wrap('/financeiro/controle-mensal?month=2026-09&acao=editar&registro=99999999-9999-9999-9999-999999999999')
  expect(await screen.findByRole('alert')).toHaveTextContent('Este valor não existe mais em setembro de 2026')
  expect(screen.queryByLabelText('Valor (R$)')).not.toBeInTheDocument()
  expect(screen.getByRole('button',{name:'Editar Energia teste'})).toBeInTheDocument()
})

function removable(failure?: number){
  const saved:Record<string,MonthlyControl>={'2026-09':control}
  const fetch=vi.spyOn(globalThis,'fetch').mockImplementation(async (input,init)=>{
    const url=new URL(String(input),'http://test.local');const last=url.pathname.split('/').at(-1)!
    if(init?.method==='DELETE'){
      if(failure)return new Response(JSON.stringify({message:'Este controle mudou. Atualize a página.'}),{status:failure})
      delete saved[last];return new Response(null,{status:204})
    }
    if(init?.method==='PUT'){const body=JSON.parse(String(init.body));saved[last]={month:last,...body,version:body.version+1};return new Response(JSON.stringify(saved[last]))}
    const months=Object.keys(saved).sort().reverse();const month=url.searchParams.get('month')??months[0]??'2026-12'
    return new Response(JSON.stringify({month,months,control:saved[month]??null}))
  })
  const calls=(method:string)=>fetch.mock.calls.filter(([,init])=>init?.method===method).map(([url,init])=>({url:String(url),body:init!.body?JSON.parse(String(init!.body)):null}))
  return {calls}
}

it('exclui o mês somente depois da confirmação e permite começar um mês em branco',async()=>{
  december();const {calls}=removable();const user=userEvent.setup();wrap('/financeiro/controle-mensal?month=2026-09')
  await user.click(await screen.findByRole('button',{name:'Excluir mês'}))
  expect(screen.getByText('Receitas R$ 100,00 · Despesas R$ 140,00')).toBeInTheDocument()
  await user.click(screen.getByRole('button',{name:'Cancelar'}))
  expect(calls('DELETE')).toHaveLength(0)
  await user.click(screen.getByRole('button',{name:'Excluir mês'}))
  await user.click(screen.getByRole('button',{name:'Excluir setembro de 2026'}))
  expect(await screen.findByText('Controle de setembro de 2026 excluído.')).toBeInTheDocument()
  expect(calls('DELETE')).toHaveLength(1)
  expect(calls('DELETE')[0].url).toContain('/monthly-controls/2026-09?version=3')
  expect(screen.queryByRole('button',{name:'Editar Energia teste'})).not.toBeInTheDocument()
  expect(screen.queryByRole('button',{name:/^Abrir /})).not.toBeInTheDocument()
  await user.click(await screen.findByRole('button',{name:'Começar dezembro de 2026'}))
  expect(await screen.findByRole('button',{name:'Editar Receita a informar'})).toBeInTheDocument()
  expect(calls('PUT')).toHaveLength(1)
  expect(calls('PUT')[0].url).toContain('/monthly-controls/2026-12')
  expect(calls('PUT')[0].body.version).toBe(0)
  expect(calls('PUT')[0].body.lines.map((line:{direction:string;amountCents:number})=>[line.direction,line.amountCents])).toEqual([['Receita',0],['Despesa',0]])
})

it('mantém o mês e mostra o motivo quando a exclusão é recusada',async()=>{
  removable(409);const user=userEvent.setup();wrap()
  await user.click(await screen.findByRole('button',{name:'Excluir mês'}))
  await user.click(screen.getByRole('button',{name:'Excluir setembro de 2026'}))
  expect(await screen.findByRole('alert')).toHaveTextContent('Este controle mudou')
  expect(screen.getByRole('button',{name:'Excluir setembro de 2026'})).toBeInTheDocument()
})
