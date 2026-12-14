import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { staffPathAllowed } from '../features/auth/staffScope'
import { AppShell } from './AppShell'
import { AuthContext, type AuthContextValue } from '../features/auth/authContext'
import type { AuthUser } from '../features/auth/types'
const operations=vi.hoisted(()=>({reload:vi.fn(async()=>{}),persistenceStatus:'connected',persistenceMessage:'',refreshFailed:false,readable:[] as string[]}))
vi.mock('../features/operations/DemoDataProvider',()=>({useOperations:()=>({...operations,canRead:(kind:string)=>operations.readable.includes(kind)})}))
vi.mock('../features/attendance/api',()=>({useBarData:()=>({data:{total:2}})}))
beforeEach(()=>{operations.reload.mockClear();operations.persistenceStatus='connected';operations.persistenceMessage='';operations.refreshFailed=false;operations.readable=[]})
const owner:AuthUser={id:'test',name:'Teste',email:'test@example.invalid',roles:['Manager'],permissions:[]}
function mount(user=owner,path='/bar/produtos'){
 const router=createMemoryRouter([{element:<AppShell/>,children:[{path:'*',element:<h1>Conteúdo</h1>}]}],{initialEntries:[path]})
 render(<QueryClientProvider client={new QueryClient()}><AuthContext.Provider value={{user,signOut:async()=>{}} as AuthContextValue}><RouterProvider router={router}/></AuthContext.Provider></QueryClientProvider>);return router
}
it('usa o mesmo menu em gestão e atendimento, com acessos móveis simplificados e secundários em Mais',async()=>{
 const router=mount();const nav=within(screen.getByRole('navigation',{name:'Atendimento para celular'}))
 expect(nav.getAllByRole('link').map(link=>link.textContent)).toEqual(['Vender','Comandas2','Receber','Caixa'])
 await userEvent.click(nav.getByRole('button',{name:'Mais'}))
 const dialog=within(screen.getByRole('dialog',{name:'Mais opções do Bar'}))
 expect(dialog.getByRole('link',{name:'Produtos e estoque'})).toHaveAttribute('href','/bar/produtos')
 expect(dialog.getByRole('link',{name:'Compras'})).toBeInTheDocument()
 expect(dialog.queryByRole('link',{name:'Fichas técnicas'})).not.toBeInTheDocument()
 await userEvent.click(dialog.getByRole('link',{name:'Compras'}))
 expect(router.state.location.pathname).toBe('/bar/compras');expect(screen.queryByRole('dialog')).not.toBeInTheDocument();router.dispose()
})
it('não oferece cadastros ou gestão de caixa ao atendente',async()=>{
 const router=mount({...owner,roles:['Operations'],permissions:['bar:catalog:read','bar:sales:operate','bar:sales:read','bar:cash:operate']},'/atendimento/vender')
 const nav=within(screen.getByRole('navigation',{name:'Atendimento para celular'}))
 expect(nav.queryByRole('link',{name:'Produtos e estoque'})).not.toBeInTheDocument()
 expect(nav.getByRole('link',{name:'Caixa'})).toHaveAttribute('href','/bar/caixa')
 expect(nav.getByRole('link',{name:'Receber'})).toHaveAttribute('href','/atendimento/receber')
 await userEvent.click(screen.getByRole('button',{name:'Mais'}))
 const extras=within(screen.getByRole('dialog',{name:'Mais opções do Bar'}))
 expect(extras.queryByRole('link',{name:'Receber'})).not.toBeInTheDocument()
 expect(extras.queryByRole('link',{name:'Compras'})).not.toBeInTheDocument();router.dispose()
})
it('mostra A receber da arena só a quem registra recebimento sem escrever no financeiro',()=>{
 const desk:AuthUser={...owner,roles:['Operations'],permissions:['bar:sales:read','bar:sales:operate','bar:cash:operate','finance:receive']}
 const router=mount(desk,'/atendimento/vender')
 expect(within(screen.getByRole('navigation',{name:'Atendimento para celular'})).getByRole('link',{name:'A receber'})).toHaveAttribute('href','/atendimento/a-receber')
 router.dispose()
})
it('abre A receber da arena para a equipe com o menu e a ação próprios, sem outros menus do Bar',()=>{
 const staff:AuthUser={...owner,roles:['Operations'],permissions:['finance:receive'],staffAccess:{typeId:'atendente',name:'Atendente',role:'Operations',menus:['receivables'],actions:['receivables.operate'],homePath:'/atendimento/a-receber'}}
 const router=mount(staff,'/atendimento/a-receber')
 const nav=within(screen.getByRole('navigation',{name:'Atendimento para celular'}))
 expect(nav.getAllByRole('link').map(link=>link.textContent)).toEqual(['A receber'])
 expect(nav.getByRole('link',{name:'A receber'})).toHaveAttribute('href','/atendimento/a-receber')
 router.dispose()
})
it('mantém acesso ao estoque sem liberar vendas ou cadastro de produtos',async()=>{
 const router=mount({...owner,roles:['Operations'],permissions:['bar:stock:read']})
 const nav=within(screen.getByRole('navigation',{name:'Atendimento para celular'}))
 expect(nav.queryAllByRole('link')).toHaveLength(0)
 await userEvent.click(screen.getByRole('button',{name:'Mais'}))
 expect(within(screen.getByRole('dialog')).getByRole('link',{name:'Produtos e estoque'})).toBeInTheDocument()
 expect(within(screen.getByRole('dialog')).queryByRole('link',{name:'Compras'})).not.toBeInTheDocument();router.dispose()
})


it.each(['/recebimentos','/importacoes','/conta'])('mantém cabeçalho e navegação sem botão global de atualização em %s',path=>{
 const router=mount(owner,path)
 expect(screen.getByRole('navigation',{name:'Localização'})).toBeInTheDocument()
 expect(screen.queryByRole('button',{name:'Atualizar dados'})).not.toBeInTheDocument()
 expect(operations.reload).not.toHaveBeenCalled()
 router.dispose()
})

it('preserva a tentativa local de recuperação quando os registros falham',async()=>{
 operations.persistenceStatus='error';operations.persistenceMessage='Falha ao carregar registros.'
 const router=mount(owner,'/')
 expect(screen.getByRole('alert')).toHaveTextContent('Falha ao carregar registros.')
 await userEvent.click(screen.getByRole('button',{name:'Tentar novamente'}))
 expect(operations.reload).toHaveBeenCalledTimes(1)
 expect(screen.queryByRole('button',{name:'Atualizar dados'})).not.toBeInTheDocument()
 router.dispose()
})

it('atendente vê cadastros e escola, sem oferecer financeiro ou compras', () => {
 operations.readable=['students','team','inventory','projects','courts','reservations','classes','enrollments','presences','rentalGroups','rentalMonths','rentalAttendances','maintenance']
 const router=mount({...owner,roles:['Operations'],permissions:['customers:read','customers:write','students:read','students:write','employees:read','inventory:read','inventory:write','projects:read','projects:write','bar:sales:operate','bar:sales:read','bar:cash:operate','bar:stock:read','finance:read','bar:purchases:manage']},'/')
 const nav=within(screen.getByRole('navigation',{name:'Área de trabalho'}))
 for(const name of ['Clientes','Agenda','Mensalistas','Aulas','Administração'])expect(nav.getByRole('link',{name})).toBeInTheDocument()
 expect(nav.queryByRole('link',{name:'Financeiro'})).not.toBeInTheDocument()
 expect(screen.getByText(/Teste · Atendente/)).toBeInTheDocument()
 router.dispose()
})


it('reúne os acessos pessoais em Conta e evita repetir a navegação na inicial', async () => {
 const router=mount(owner,'/')
 expect(screen.queryByRole('navigation',{name:'Localização'})).not.toBeInTheDocument()
 const account=screen.getByText('Conta',{exact:true}).closest('details')!
 expect(account).not.toHaveAttribute('open')
 await userEvent.click(within(account).getByText('Conta',{exact:true}))
 expect(account).toHaveAttribute('open')
 expect(within(account).getByRole('link',{name:'Minha área'})).toHaveAttribute('href','/minha-area')
 expect(within(account).getByRole('link',{name:'Segurança'})).toHaveAttribute('href','/conta')
 router.dispose()
})
it('oferece a área de trabalho e a conta no menu móvel do atendente sem permissões de gestão', async () => {
 const router=mount({...owner,roles:['Operations'],permissions:['bar:sales:operate','bar:sales:read','bar:cash:operate']},'/atendimento/vender')
 expect(screen.queryByRole('button',{name:'Menu'})).not.toBeInTheDocument()
 await userEvent.click(within(screen.getByRole('navigation',{name:'Atendimento para celular'})).getByRole('button',{name:'Mais'}))
 const dialog=within(screen.getByRole('dialog'))
 expect(dialog.getByRole('link',{name:'Área de trabalho'})).toHaveAttribute('href','/')
 expect(dialog.getByRole('link',{name:'Minha área'})).toHaveAttribute('href','/minha-area')
 expect(dialog.queryByRole('link',{name:'Compras'})).not.toBeInTheDocument()
 await userEvent.click(dialog.getByRole('link',{name:'Minha área'}))
 expect(router.state.location.pathname).toBe('/minha-area')
 expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
 router.dispose()
})

it('mantém Pedidos fora dos menus e destaca as pendências em Comandas',async()=>{
 const router=mount(owner,'/atendimento/comandas')
 expect(screen.queryByRole('link',{name:/^Pedidos/})).not.toBeInTheDocument()
 const mobile=within(screen.getByRole('navigation',{name:'Atendimento para celular'}))
 expect(mobile.getByLabelText('2 comandas com pendências')).toBeInTheDocument()
 expect(screen.getByRole('navigation',{name:'Atendimento para celular'})).toHaveStyle({gridTemplateColumns:'repeat(5, minmax(0, 1fr))'})
 await userEvent.click(mobile.getByRole('button',{name:'Mais'}));expect(within(screen.getByRole('dialog')).queryByRole('link',{name:/Pedidos/})).not.toBeInTheDocument();router.dispose()
})
it('mantém a rota antiga com Comandas ativa para recuperar pedidos anteriores',()=>{
 const router=mount(owner,'/atendimento/pedidos');const nav=within(screen.getByRole('navigation',{name:'Atendimento para celular'}))
 expect(nav.getByRole('link',{name:/Comandas/})).toHaveAttribute('aria-current','page');expect(nav.queryByRole('link',{name:/Pedidos/})).not.toBeInTheDocument();router.dispose()
})

it('ocultar Pedidos preserva o escopo do atendente e o acesso de recuperação',()=>{
 const user:AuthUser={...owner,roles:['Operations'],permissions:['bar:sales:read','bar:sales:operate','bar:cash:operate'],staffAccess:{typeId:'bar',name:'Bar',role:'Operations',menus:['bar.sell','bar.tabs','bar.orders','bar.receive','bar.cash'],actions:['bar.sell','bar.tabs','bar.orders','bar.receive','bar.cash'],homePath:'/atendimento/vender'}}
 const router=mount(user,'/atendimento/vender');expect(screen.queryByRole('link',{name:/^Pedidos/})).not.toBeInTheDocument();expect(staffPathAllowed(user,'/atendimento/pedidos')).toBe(true);expect(user.staffAccess!.actions).toContain('bar.orders');expect(within(screen.getByRole('navigation',{name:'Atendimento para celular'})).getByRole('link',{name:'Vender'})).toBeInTheDocument();router.dispose()
})

it('abre o fluxo do Bar do gestor sem sidebar e conserva gestão e conta em Mais',async()=>{
 const router=mount(owner,'/bar/compras')
 expect(document.querySelector('.app-shell-attendance > .side-nav')).not.toBeInTheDocument()
 const header=document.querySelector('.bar-workspace-header')!
 expect(Array.from(header.querySelectorAll('nav a')).map(link=>link.textContent)).toEqual(['Vender','Comandas2','Receber','Caixa','Checklist','Lista de compras'])
 expect(header.querySelector('button')).toHaveClass('is-active')
 await userEvent.click(screen.getByRole('button',{name:'Mais'}))
 const dialog=within(screen.getByRole('dialog'))
 for(const name of ['Produtos e estoque','Cardápio','Compras','Resumo','Área de trabalho','Segurança'])expect(dialog.getByRole('link',{name})).toBeInTheDocument()
 expect(dialog.getByRole('link',{name:'Compras'})).toHaveAttribute('aria-current','page')
 router.dispose()
})

it('mostra a lista de compras no menu superior, sem ocupar a barra do celular nem destacar Mais',()=>{
 const router=mount(owner,'/bar/lista-de-compras')
 const header=document.querySelector('.bar-workspace-header')!
 expect(header.querySelector('nav a[href="/bar/lista-de-compras"]')).toHaveAttribute('aria-current','page')
 expect(header.querySelector('button')).not.toHaveClass('is-active')
 expect(within(screen.getByRole('navigation',{name:'Atendimento para celular'})).queryByRole('link',{name:'Lista de compras'})).not.toBeInTheDocument()
 router.dispose()
})

it('não oferece recebimento ao perfil de Bar sem o menu autorizado',()=>{
 const user:AuthUser={...owner,roles:['Operations'],permissions:['bar:sales:operate','bar:sales:read','bar:cash:operate'],staffAccess:{typeId:'bar',name:'Bar',role:'Operations',menus:['bar.sell','bar.tabs'],actions:['bar.sell','bar.tabs'],homePath:'/atendimento/vender'}}
 const router=mount(user,'/atendimento/vender')
 const mobile=within(screen.getByRole('navigation',{name:'Atendimento para celular'}))
 expect(mobile.queryByRole('link',{name:'Receber'})).not.toBeInTheDocument()
 expect(mobile.queryByRole('link',{name:'Caixa'})).not.toBeInTheDocument()
 expect(document.querySelector('.bar-workspace-header a[href="/atendimento/receber"]')).not.toBeInTheDocument()
 expect(mobile.getByRole('button',{name:'Mais'})).toBeInTheDocument()
 router.dispose()
})

it('leva o atendente do Bar à lista de compras e à conta por Mais', async () => {
 const menus=['bar.sell','bar.tabs','bar.receive','bar.cash']
 const user={...owner,roles:['Operations'],permissions:['bar:sales:operate','bar:sales:read','bar:cash:operate'],staffAccess:{typeId:'bar',name:'Bar',role:'Operations',menus,actions:['bar.sell','bar.receive','bar.cash'],homePath:'/atendimento/vender'}} as AuthUser
 const router=mount(user,'/atendimento/vender')
 const mobile=within(screen.getByRole('navigation',{name:'Atendimento para celular'}))
 await userEvent.click(mobile.getByRole('button',{name:'Mais'}))
 const dialog=within(screen.getByRole('dialog',{name:'Mais opções do Bar'}))
 expect(within(dialog.getByRole('navigation',{name:'Gestão do Bar'})).getAllByRole('link').map(link=>link.textContent)).toEqual(['Checklist','Lista de compras'])
 expect(dialog.getByRole('link',{name:'Segurança'})).toBeInTheDocument()
 expect(dialog.getByRole('button',{name:'Sair'})).toBeInTheDocument()
 router.dispose()
})
