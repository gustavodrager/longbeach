import { FormattedInput } from '../../components/FormattedInput'
import { BarStockPage } from './StockPages'
import { StockActions, StockPage } from './StockUi'
import { ProductRow } from './ProductRow'
import { type Balance } from './BarCore'
import { label, money, type Named, type Managed, type Sale, useBar, useAction, Notice, QueryNotice, useBarStock, StockNotice, Input, Select, formData, str, num } from './BarCore'
export { BarStockPage, BarCountsPage, BarLossesPage } from './StockPages'
import { type FormEvent, type ReactNode } from 'react'
import { Link, Outlet } from 'react-router-dom'
import { useAuth } from '../auth/authContext'
import { hasPermission, hasStaffAction, hasStaffMenu } from '../auth/access'
import { canOperateStock } from './staffAccess'

import { ActionPanel, Disclosure, EditorPanel, useContextSearchParams } from '../../components/managementUi'
import { Empty, Field, Pagination, Search, useFilters } from '../../pages/arenaUi'

export function BarLayout() { return <Outlet/> }

function PagedItems<T>({items,children}:{items:T[]|undefined;children:(item:T)=>ReactNode}) {
  if (!items) return null
  return items.length ? <Pagination total={items.length}>{(start,end)=><>{items.slice(start,end).map(children)}</>}</Pagination> : <Empty>Nenhum registro disponível nesta lista.</Empty>
}

export function BarProductsPage() {
  const {user}=useAuth()
  return hasPermission(user,'bar:catalog:write') ? <ProductCatalog/> : <BarStockPage balancesOnly/>
}
function ProductCatalog() {
  const {user}=useAuth();const canEdit=canOperateStock(user,'bar:catalog:write');const canAdjust=canEdit&&hasPermission(user,'bar:supervise');const balances=useBar<Balance[]>('/stock/balances',hasPermission(user,'bar:stock:read'));
  const categories=useBar<Named[]>('/categories'); const products=useBar<Managed[]>('/products');const a=useAction();const filters=useFilters();const [params,setParams]=useContextSearchParams()
  const editing=canEdit&&(params.get('acao')==='editar'||params.get('acao')==='novo')
  const edit=canEdit&&params.get('acao')==='editar'?products.data?.find(item=>item.product.id===params.get('registro'))??null:null
  const suppliers=useBar<Named[]>('/suppliers',editing)
  const show=(item?:Managed)=>setParams(current=>{const next=new URLSearchParams(current);next.set('acao',item?'editar':'novo');if(item)next.set('registro',item.product.id);else next.delete('registro');return next},{preventScrollReset:true})
  const close=()=>setParams(current=>{const next=new URLSearchParams(current);next.delete('acao');next.delete('registro');return next},{replace:true,preventScrollReset:true})
  const stockStatus=params.get('low')==='1'||['low','minimum'].includes(params.get('status')??'')?'low':params.get('status')==='empty'?'empty':''
  const byProduct=new Map(balances.data?.filter(b=>b.locationId==='b0000000-0000-0000-0000-000000000002').map(b=>[b.productId,b]))
  const rows=(products.data??[]).filter(x=>x.product.active!==false).filter(x=>{const b=byProduct.get(x.product.id);return !stockStatus || !!b && b.alertEligible && (stockStatus==='empty'?b.available<=0:b.low)}).filter(({product:p})=>`${p.name} ${p.code} ${p.barcode??''}`.toLocaleLowerCase('pt-BR').includes(filters.query.toLocaleLowerCase('pt-BR')))
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    const f = formData(e); if(!canEdit)return; const input = { code: edit?.product.code ?? '', name: str(f,'name'), shortName: str(f,'shortName') || str(f,'name').slice(0,80), categoryId: str(f,'categoryId') || null, saleUnit: str(f,'saleUnit'), purchaseUnit: str(f,'purchaseUnit') || str(f,'saleUnit'), conversionFactor: num(f,'conversionFactor'), salePrice: num(f,'salePrice'), averageCost: num(f,'averageCost'), minimumStock: num(f,'minimumStock'), prepared: f.has('prepared'), controlsStock: f.has('controlsStock'), favorite: f.has('favorite'), availableForSale: f.has('availableForSale'), active: edit?.product.active ?? true, displayOrder: num(f,'displayOrder'), version: edit?.product.version, barcode: str(f,'barcode')||null, imageUrl: str(f,'imageUrl')||null,mainSupplierId:str(f,'mainSupplier')||null }
    const result=await a.run('/products'+(edit?'/'+edit.product.id:''),input,edit?'PUT':'POST');if(result)close()
  }
  return <StockPage title="Produtos e estoque"><div className="bar-page-actions">{canEdit&&<button className="primary-button" onClick={()=>show()}>Novo produto</button>}{['bar:stock:read','bar:stock:manage','bar:stock:output','bar:purchases:manage'].some(permission=>hasPermission(user,permission))&&<StockActions/>}</div>
    {!editing&&<Notice action={a}/>}<QueryNotice query={products}/>
    <div className="compact-filters product-filters"><Search filters={filters} placeholder="Buscar produto ou código…"/>{hasPermission(user,'bar:stock:read')&&<Field label="Disponibilidade" value={stockStatus} onChange={value=>setParams(current=>{const next=new URLSearchParams(current);next.delete('low');next.delete('page');value?next.set('status',value):next.delete('status');return next})} options={[{value:'',label:'Todos'},{value:'low',label:'Repor'},{value:'empty',label:'Esgotados'}]}/>}</div>{hasPermission(user,'bar:stock:read')&&<QueryNotice query={balances}/>}
    <p className="arena-hint">{rows.length} produtos nesta seleção</p>
    {rows.length?<Pagination total={rows.length}>{(start,end)=><div className="responsive-records product-records"><table aria-label="Produtos do bar"><thead><tr>{['Produto','Preço','Custo','Disponível','Ação'].map(c=><th key={c}>{c}</th>)}</tr></thead><tbody>{rows.slice(start,end).map(x=><ProductRow key={x.product.id+(edit?.product.id===x.product.id&&(!canAdjust||balances.isSuccess)?'-editing':'')} item={x} balance={balances.data?.find(b=>b.productId===x.product.id&&b.locationId==='b0000000-0000-0000-0000-000000000002')} stockReady={balances.isSuccess} canAdjust={canAdjust} canEdit={canEdit} categories={categories.data??[]} suppliers={suppliers.data??[]} editing={edit?.product.id===x.product.id&&(!canAdjust||balances.isSuccess)} onEdit={()=>show(x)} onClose={close}/>)}</tbody></table></div>}</Pagination>:!products.isLoading&&!products.isError&&<Empty>Nenhum produto nesta seleção.</Empty>}
    <Disclosure title="Produtos sem venda e cortesias"><p>Preço zero identifica um insumo ou produto sem venda: ele pode compor fichas técnicas e movimentar estoque, mas não aparece no atendimento. Cortesias exigem autorização da supervisão.</p></Disclosure>
    {canEdit&&params.get('acao')==='novo'?<EditorPanel title={edit?'Editar produto':'Novo produto'} className="stock-clean" busy={a.busy} onClose={close}><Notice action={a}/><QueryNotice query={categories}/><QueryNotice query={suppliers}/>{categories.isSuccess&&suppliers.isSuccess&&<form key={edit?.product.id ?? 'new'} className="operation-card bar-form" onSubmit={submit}><div className="field-grid">
      <Input name="name" label="Nome" value={edit?.product.name} />
      <Input name="salePrice" label="Preço de venda (R$)" type="money" value={edit?.product.salePrice} />
      <Input name="saleUnit" label="Unidade de venda" value={edit?.product.saleUnit ?? 'un'} />
      </div><label className="bar-check"><input name="availableForSale" type="checkbox" defaultChecked={edit?.product.availableForSale ?? true} />Disponível para venda</label><p className="arena-hint">{edit ? `Código interno: ${edit.product.code}` : 'Código interno gerado automaticamente ao salvar.'}</p>
      <Disclosure title="Mais opções"><p className="arena-hint">Sem escolher uma categoria, o produto fica em “Sem categoria”. Sem preencher, o nome no PDV acompanha o nome informado e a compra usa a mesma unidade da venda. Código de barras só deve ser informado se o produto possuir um.</p><div className="field-grid">
      <label className="bar-field">Categoria (opcional)<select name="categoryId" defaultValue={categories.data?.find(c=>c.id===edit?.product.categoryId)?.name==='Sem categoria'?'':edit?.product.categoryId??''}><option value="">Sem categoria</option>{categories.data?.filter(c=>c.name!=='Sem categoria').map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
      <Input name="shortName" label="Nome no PDV (opcional)" value={edit?.product.shortName} required={false}/>
      <Input name="barcode" label="Código de barras (opcional)" value={edit?.product.barcode} required={false}/>
      <Input name="imageUrl" label="Imagem — URL HTTPS do storage (opcional)" value={edit?.product.imageUrl} type="url" required={false}/>
      <label className="bar-field">Fornecedor principal<select name="mainSupplier" defaultValue={edit?.mainSupplierId??''}><option value="">A definir</option>{suppliers.data?.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
      <Input name="purchaseUnit" label="Unidade de compra (opcional)" value={edit?.purchaseUnit} required={false}/>
      <Input name="conversionFactor" label="Unidades de venda por unidade de compra" type="number" step="0.001" value={edit?.conversionFactor ?? 1} />
      <Input name="averageCost" label="Custo médio por unidade de venda (R$)" type="money" decimalPlaces={6} value={edit?.averageCost ?? 0} /><Input name="minimumStock" label="Estoque mínimo" type="number" step="0.001" value={edit?.product.minimumStock ?? 0} /><Input name="displayOrder" label="Ordem no PDV" type="number" value={edit?.product.displayOrder ?? 0} />
      <label><input name="controlsStock" type="checkbox" defaultChecked={edit?.product.controlsStock ?? true} /> Controla estoque</label><label><input name="favorite" type="checkbox" defaultChecked={edit?.product.favorite ?? false} /> Favorito</label>
    <label className="bar-check"><input name="prepared" type="checkbox" defaultChecked={edit?.product.prepared ?? false}/>Precisa preparar (vai para Pedidos)</label></div></Disclosure><div className="form-actions"><button disabled={a.busy}>Salvar produto</button><button className="secondary-link" type="button" onClick={close}>Cancelar</button></div></form>}</EditorPanel>:editing&&!edit&&!products.isLoading&&<p role="alert">Produto não encontrado. <button onClick={close}>Voltar à lista</button></p>}
  </StockPage>
}
export { BarCashPage } from './CashPage'
export { BarPurchasesPage } from './PurchasesPage'

