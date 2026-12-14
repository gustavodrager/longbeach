import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { apiFetch } from '../../lib/http'
import { Link, useSearchParams } from 'react-router-dom'
import { hasPermission, hasStaffAction, hasStaffMenu } from '../auth/access'
import { useAuth } from '../auth/authContext'
import { BarFrame, LoadState, useBarConnection } from './Core'
import { Feedback, Header, Icon, Products, Summary } from './components'
import { money, useBarCommand, useBarData, useIntent, type CatalogItem, type Tab, type TabItem } from './api'
import { TabChargeForm, TabChargeRows, tabCharges } from './TabCharges'
import { SaleDestination } from './SaleDestination'
import { TabNameEditor } from './TabNameEditor'
import { tabTitle } from './tabTitle'
import { TabItemHistory } from './TabItemHistory'
import { useDirectSales } from './useDirectSales'
import { useDirectSalesPending } from './directSalesPending'
import './direct-sale.css'

export function DirectTabSale({ tabId }: { tabId: string }) {
  const { user } = useAuth(); const connection = useBarConnection()
  const charge = useBarCommand(); const chargeIntent = useIntent(tabId); const [addingValue, setAddingValue] = useState(false)
  const canAddValue = Boolean(hasPermission(user,'bar:sales:operate') && hasStaffMenu(user,'bar.tabs') && hasStaffAction(user,'bar.tabs'))
  const [search] = useSearchParams()
  const requestedReturn = search.get('retorno')
  const returnTo = requestedReturn && /^\/atendimento\/comandas(?:\?|$)/.test(requestedReturn) ? requestedReturn : ''
  const detailsPath = `/atendimento/comandas/${tabId}${returnTo ? `?retorno=${encodeURIComponent(returnTo)}` : ''}`
  const query = useQuery<Tab>({ queryKey: ['bar-runtime', user?.id, `/tabs/${tabId}`], enabled: Boolean(user),
    queryFn: ({ signal }) => apiFetch<Tab>(`/api/v1/bar/tabs/${tabId}`, { signal }),
    staleTime: 0, refetchOnMount: 'always', refetchOnWindowFocus: 'always', refetchInterval: 15_000,
    structuralSharing: (previous, next) => {
      const old = previous as Tab | undefined; const incoming = next as Tab
      return old && (old.version ?? 0) > (incoming.version ?? 0) ? old : incoming
    } })
  const tab = query.isError ? undefined : query.data
  const catalog = useBarData<CatalogItem[]>(`/tabs/catalog?locationId=${encodeURIComponent(tab?.locationId ?? '')}`, Boolean(tab?.locationId))
  const authorized = Boolean(hasPermission(user,'bar:sales:operate') && hasStaffMenu(user,'bar.sell') && hasStaffAction(user,'bar.sell') && hasStaffMenu(user,'bar.orders') && hasStaffAction(user,'bar.orders'))
  const known = Boolean(tab?.id === tabId && !query.isError)
  const open = tab?.state === 'Open'
  const accepting = authorized && known && open && !catalog.isError && Boolean(catalog.data)
  const canReverse = authorized
  const allPending = useDirectSalesPending(tabId, user?.id)
  const removal = useDirectSales(user?.id ?? '', tabId, { authorized: canReverse, known, open, accepting: canReverse && accepting, online: connection.online }, 'remove')
  const removalSettled = removal.queue.entries.length === 0 && !removal.saving && removal.adding === 0 && !removal.storageError
  const sales = useDirectSales(user?.id ?? '', tabId, { authorized, known, open, accepting: accepting && removalSettled && !allPending.removal && !allPending.unreadable, online: connection.online, suspended: !removalSettled || allPending.removal || allPending.unreadable })
  const pending = sales.queue.entries
  const blocked = !removalSettled || allPending.removal || allPending.unreadable || !accepting || !connection.online || sales.accessBlocked || Boolean(sales.storageError) || pending.length >= 500
  const pendingProducts = new Set(allPending.productIds)
  const navigationLocked = sales.adding > 0 || removal.adding > 0
  const settled = removalSettled && !allPending.blocked && pending.length === 0 && sales.adding === 0 && !sales.saving && !sales.storageError
  // A value waits for the products still being registered, so both reach the tab in order.
  const chargeWaits = pending.length > 0 || sales.adding > 0 || sales.saving || removal.queue.entries.length > 0 || removal.saving || removal.adding > 0
  const quantities = new Map<string, number>()
  tab?.items.filter(item => ['Accepted','Fulfilled'].includes(item.state)).forEach(item => quantities.set(item.productId,(quantities.get(item.productId) ?? 0)+item.quantity))
  const registered = Array.from(quantities,([productId,quantity])=>({productId,quantity}))
  const consumption = new Map<string, { productId: string; name: string; quantity: number; unitPrice: number; total: number; state: string; notes?: string | null; removable?: TabItem }>()
  tab?.items.filter(item=>['Accepted','Fulfilled'].includes(item.state)).forEach(item=>{
    const key=JSON.stringify([item.productId,item.name,item.unitPrice,item.notes,item.state]); const previous=consumption.get(key)
    // A row action must address this exact price/notes/state group. Older batch
    // rows still use the supervised correction available in the tab details.
    consumption.set(key,{productId:item.productId,name:item.name,quantity:(previous?.quantity ?? 0)+item.quantity,unitPrice:item.unitPrice,total:(previous?.total ?? 0)+item.total,state:item.state,notes:item.notes,removable:item.quantity === 1 ? item : previous?.removable})
  })
  return <BarFrame className="lb-sell lb-direct-sale">
    {known ? <h1 className="lb-direct-screen-title">Vender · {tabTitle(tab!)}</h1> : <Header title="Vender" back={!navigationLocked ? detailsPath : undefined} />}
    <div className="lb-direct-feedback">
      <LoadState query={query} /><LoadState query={catalog} />
      {(sales.storageError || removal.storageError) && <p className="ux-notice error" role="alert">{sales.storageError || removal.storageError} Verifique o espaço do dispositivo e reabra esta comanda para retomar os registros guardados. Não apague os dados do aplicativo enquanto houver registros em conferência.</p>}
      {removal.queue.entries.length > 0 && <section className="ux-panel" aria-label="Retirada em conferência"><p role="status">{removal.queue.paused ? 'Confira a retirada pendente antes de continuar.' : 'Retirando uma unidade…'}</p>{removal.queue.error && <p role="alert">{removal.queue.error}</p>}{removal.queue.paused && <button className="ux-button primary" disabled={!canReverse || !known || !connection.online || removal.saving || Boolean(removal.storageError)} onClick={() => void removal.resume()}>Retomar retirada</button>}{removal.queue.entries[0] && !removal.queue.entries[0].attempted && <button className="ux-button secondary" disabled={removal.saving} onClick={() => void removal.removeUnsent(removal.queue.entries[0].operationId)}>Cancelar retirada não enviada</button>}{removal.queue.rejectedId && <button className="ux-button secondary" disabled={removal.saving} onClick={() => void removal.removeUnsent(removal.queue.rejectedId!)}>Descartar retirada recusada</button>}</section>}
      {removal.message && <p role="status" className="ux-notice success">{removal.message}</p>}
      {(sales.notice || removal.notice) && <p role="status" className="ux-notice warning">{sales.notice || removal.notice}</p>}
      {!connection.online && <p className="ux-notice warning" role="status">Sem conexão. Novos toques estão bloqueados; os registros guardados permanecem nesta comanda.</p>}
    </div>
    {known && <>
      {!open && <p className="ux-notice warning" role="status">Esta comanda está {tab?.state === 'Cancelled' ? 'cancelada' : 'encerrada'} e não recebe novos produtos.{pending.length > 0 && ' Os registros pendentes foram preservados para conferência.'}</p>}
      <div className={`lb-sale-workspace${!open ? ' lb-direct-readonly' : ''}`}>
        {open && <div className="lb-sale-catalog"><Products variant="bar" products={catalog.data ?? []} cart={registered} onChange={() => {}} onAdd={product => void sales.add(product)} canAdd={product => !pendingProducts.has(product.id)} disabled={blocked} /><p className="lb-direct-help">Cada toque adiciona uma unidade e registra a entrega. Use + e − na comanda para repetir ou retirar unidades.</p></div>}
        <aside className="lb-sale-summary" aria-label="Consumo registrado"><section className="ux-panel lb-direct-account">
          <header className="lb-direct-identity">
            {!navigationLocked && <Link className="lb-direct-back" aria-label="Voltar" to={detailsPath}><Icon name="back" /></Link>}
            <h2>{tabTitle(tab!)}</h2>
          </header>
          <div className="lb-direct-account-body">
            <div className="lb-direct-identification"><TabNameEditor tab={tab!} disabled={navigationLocked || !connection.online} /><SaleDestination tab={tab} locked={navigationLocked || !connection.online} hasDraft={false} />
              {open && canAddValue && <button type="button" className="ux-button secondary" aria-expanded={addingValue} disabled={navigationLocked || !connection.online || charge.busy} onClick={() => setAddingValue(value => !value)}>Adicionar valor</button>}
              {open && canAddValue && addingValue && <TabChargeForm tabId={tabId} command={charge} intent={chargeIntent} disabled={charge.busy} blocked={chargeWaits || navigationLocked || !connection.online} onClose={() => setAddingValue(false)} />}</div>
            {open && addingValue && chargeWaits && <p className="ux-note">Aguarde os produtos em registro antes de adicionar o valor.</p>}
            <Feedback error={charge.error} message={charge.message} />
            <div className="lb-direct-consumption-heading"><h3 className="lb-direct-consumption-title">Na comanda</h3><TabItemHistory tab={tab!} /></div>
            {consumption.size === 0 && tabCharges(tab!).length === 0 && <p className="ux-note">Nenhum consumo confirmado.</p>}
            <TabChargeRows tab={tab!} />
            {Array.from(consumption,([key,item])=>{
              // Repeating goes through the same direct sale as the catalog: today's price and no notes.
              const product = catalog.data?.find(row=>row.id===item.productId)
              const repeatable = product && product.salePrice === item.unitPrice && !item.notes ? product : undefined
              return <article className="lb-direct-consumption-row" key={key} aria-label={`${item.name} · ${money(item.unitPrice)}${item.notes ? ` · ${item.notes}` : ''}`}>
                <div className="lb-direct-item-description"><strong>{item.quantity} × {item.name}</strong><small>{money(item.unitPrice)} cada</small>{item.notes && <small>{item.notes}</small>}{item.state === 'Accepted' && <small className="lb-direct-delivery-pending">Entrega pendente</small>}{open && catalog.data && !repeatable && <small>{!product ? 'Fora do catálogo de venda' : item.notes ? 'Com observação: o + não repete' : 'Preço mudou: adicione pelo catálogo'}</small>}</div>
                <div className="lb-direct-item-controls"><strong>{money(item.total)}</strong>{open && <div className="lb-direct-row-stepper"><button type="button" className="lb-direct-minus" aria-label={`Retirar uma unidade de ${item.name}`} disabled={blocked || !canReverse || !settled || !item.removable} onClick={() => { if (!blocked && canReverse && settled && item.removable) void removal.remove(item.removable, true) }}><Icon name="minus" size={18} /></button><button type="button" className="lb-direct-repeat" aria-label={`Adicionar mais uma unidade de ${item.name}`} disabled={blocked || !repeatable || pendingProducts.has(item.productId)} onClick={() => { if (repeatable) void sales.add(repeatable) }}><Icon name="plus" size={18} /></button></div>}</div>
              </article>
            })}
            {sales.message && <p role="status" className="ux-notice success">{sales.message}</p>}
            {pending.length > 0 && <div id="direct-sales-pending" className="lb-direct-pending" aria-label="Lançamentos pendentes">
              <p role="status">{sales.queue.paused ? 'Há lançamentos em conferência.' : `Registrando ${pending.length} unidade(s)…`}</p>
              <p>{money(pending.reduce((sum,row)=>sum+row.price,0))} em lançamentos aguardando confirmação. Alguns já podem constar no saldo.</p>
              {sales.queue.paused && <p>Você pode registrar outros produtos e atender outras comandas. Confira estas pendências antes de receber esta conta.</p>}
              {pending.map(row=><div key={row.operationId}>
                <span>1 × {row.name}</span>
                {row.error && <p role="alert">{row.error}</p>}
                {row.state === 'retry' && <small>Nova tentativa automática em andamento.</small>}
                {row.traceId && <small>Referência para suporte: {row.traceId}</small>}
                {(sales.queue.paused || !open) && (!row.attempted || row.state === 'rejected') && <button className="ux-button secondary" disabled={sales.saving} onClick={()=>void sales.removeUnsent(row.operationId)}>Remover {row.name} não registrado</button>}
              </div>)}
              {sales.queue.paused && <button className="ux-button primary" disabled={!connection.online || !authorized || !known || sales.saving || Boolean(sales.storageError)} onClick={()=>void sales.resume()}>Retomar registros</button>}
            </div>}
            {allPending.other && <p className="ux-notice warning">Há registros em conferência iniciados com outra conta neste dispositivo. Retome-os pela conta original antes de receber.</p>}
            {sales.adding > 0 && <p role="status">Guardando toque…</p>}
          </div>
          <footer className="lb-direct-account-footer">
            <Summary tab={tab!} inReview={!settled} variant="bar" />
            {!settled && <p className="lb-direct-queue-state">{!removalSettled || allPending.removal ? 'Retirada em conferência' : allPending.other ? 'Registros de outra conta em conferência' : sales.queue.paused ? 'Confira os registros pendentes' : `${pending.length + sales.adding} unidade(s) aguardando registro`}</p>}
            <div className="ux-actions lb-direct-actions"><span className="lb-direct-mobile-balance"><small>{tabTitle(tab!)}</small><strong>Saldo confirmado: {money(tab!.due)}</strong></span>{sales.queue.paused && <a className="ux-button secondary" href="#direct-sales-pending">Ver registros pendentes</a>}{settled && open && tab!.payable > 0 && hasStaffMenu(user,'bar.receive') && hasStaffAction(user,'bar.receive') && <Link className="ux-button primary" to={`/atendimento/receber/${tabId}`}>Receber · {money(tab!.payable)}</Link>}</div>
            {!navigationLocked && hasStaffMenu(user,'bar.tabs') && <Link className="ux-button secondary lb-direct-details" to={detailsPath}>Ver comanda e corrigir itens</Link>}
          </footer>
        </section></aside>
      </div>
    </>}
  </BarFrame>
}
