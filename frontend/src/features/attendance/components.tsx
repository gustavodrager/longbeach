import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Icon, Status } from '../prototype/components'
import { dateTime, itemLabels, money, paymentLabel, type CatalogItem, type CartLine, type Tab, type TabItem, type TabPayment } from './api'
export { Icon, Status }

export function Header({ title, description, back, children, level = 1 }: { title: string; description?: string; back?: string; children?: ReactNode; level?: 1 | 2 }) {
  const Title = level === 2 ? 'h2' : 'h1'
  return <header className="ux-page-header">{back && <Link className="ux-back" to={back}><Icon name="back" />Voltar</Link>}<div className="ux-heading-line"><div><Title>{title}</Title>{description && <p className="ux-description">{description}</p>}</div>{children}</div></header>
}
export function Feedback({ error, message, busy }: { error?: string; message?: string; busy?: boolean }) {
  return <>{error && <p className="ux-notice error" role="alert"><Icon name="alert" />{error}</p>}{message && <p className="ux-notice success" role="status"><Icon name="check" />{message}</p>}{busy && <p className="ux-note" role="status">Aguardando confirmação…</p>}</>
}
export function Empty({ title, children }: { title: string; children?: ReactNode }) { return <section className="ux-empty"><span className="ux-empty-symbol"><Icon name="sell" size={32} /></span><h2>{title}</h2>{children}</section> }
export function WorkflowSteps({ current }: { current: 'products' | 'review' | 'payment' }) {
  const steps = [{ key: 'products', label: 'Escolher' }, { key: 'review', label: 'Conferir' }, { key: 'payment', label: 'Receber' }]
  const active = steps.findIndex(step => step.key === current)
  return <ol className="lb-order-steps" aria-label="Etapas da venda">{steps.map((step, index) => <li key={step.key} className={index === active ? 'current' : index < active ? 'complete' : ''} aria-current={index === active ? 'step' : undefined}><span aria-hidden="true">{index < active ? <Icon name="check" size={18} /> : index + 1}</span>{step.label}</li>)}</ol>
}
export function BalanceState({ tab, client = false }: { tab: Tab; client?: boolean }) {
  const requested = tab.items.some(item => item.state === 'Requested')
  const empty = tab.total === 0 && tab.paid === 0
  const title = tab.pending > 0 ? 'Aguarde a confirmação do pagamento' : requested ? 'Esperando a equipe confirmar' : empty ? 'Nenhum valor para pagar' : 'Tudo pago'
  const description = tab.pending > 0 ? 'O pagamento ainda está sendo conferido. Aguarde antes de pagar novamente.' : requested ? 'Seu pedido só entra no total depois de ser aceito pela equipe.' : empty ? client ? 'Os itens aceitos pela equipe aparecerão no total da sua comanda.' : 'Adicione produtos ou aguarde a confirmação dos pedidos.' : client ? 'Obrigado! Você pode acompanhar os pedidos na sua comanda.' : 'O saldo desta comanda foi recebido.'
  return <div className={`lb-balance-state ${tab.pending > 0 || requested ? 'waiting' : 'settled'}`} role="status"><span className="lb-balance-icon"><Icon name={tab.pending > 0 || requested ? 'clock' : empty ? 'tabs' : 'check'} size={30} /></span><div><h2>{title}</h2><p>{description}</p></div></div>
}
export function Summary({ tab, client = false, inReview = false, variant = 'default' }: { tab: Tab; client?: boolean; inReview?: boolean; variant?: 'default' | 'bar' }) {
  if (client) return <div className="client-balance" aria-label="Valores da comanda"><p>Saldo da comanda</p><strong>{money(tab.due)}</strong>{tab.pending > 0 && <p role="status">{money(tab.pending)} aguardando confirmação. Não pague esse valor novamente.{tab.payable > 0 && ` Restante disponível para pagar: ${money(tab.payable)}.`}</p>}<details><summary>Ver valores</summary><p>Total confirmado: {money(tab.total)} · Já pago: {money(tab.paid)}</p>{Boolean(tab.discount) && <p>Desconto: {money(tab.discount!)}</p>}</details></div>
  if (variant === 'bar') return <div className="lb-bar-summary">
    {Boolean(tab.discount) && <p className="ux-note">Consumo: {money(tab.gross ?? tab.total + (tab.discount ?? 0))} · Desconto / cortesia autorizado: {money(tab.discount ?? 0)}</p>}
    <dl aria-label="Valores da comanda">
      <div className="lb-bar-summary-detail"><dt>Total confirmado</dt><dd>{money(tab.total)}</dd></div>
      <div className="lb-bar-summary-detail"><dt>Já pago</dt><dd>{money(tab.paid)}</dd></div>
      {tab.pending > 0 && <div className="lb-bar-summary-detail"><dt>Pagamento pendente</dt><dd>{money(tab.pending)}</dd></div>}
      <div className={`lb-bar-summary-total${inReview ? ' is-in-review' : ''}`}><dt>{inReview ? 'Saldo em conferência' : 'Falta pagar'}</dt><dd>{inReview ? 'Conferir itens' : money(tab.due)}</dd></div>
    </dl>
    {inReview && <p className="lb-bar-confirmed-balance">Saldo confirmado: <strong>{money(tab.due)}</strong></p>}
  </div>
  return <>{Boolean(tab.discount) && <p className="ux-note">Consumo: {money(tab.gross ?? tab.total + (tab.discount ?? 0))} · Desconto / cortesia autorizado: {money(tab.discount ?? 0)}</p>}<dl className="ux-summary" aria-label="Valores da comanda"><div><dt>{inReview ? 'Total confirmado' : 'Total'}</dt><dd>{money(tab.total)}</dd></div><div><dt>Já pago</dt><dd>{money(tab.paid)}</dd></div><div><dt>Pagamento pendente</dt><dd>{money(tab.pending)}</dd></div><div className="ux-total"><dt>{inReview ? 'Saldo em conferência' : 'Falta pagar'}</dt><dd>{inReview ? 'Conferir itens' : money(tab.due)}</dd></div></dl></>
}
export function ItemStatus({ item }: { item: TabItem }) { return <Status tone={item.state === 'Fulfilled' ? 'success' : item.state === 'Requested' || item.state === 'Accepted' ? 'warning' : item.state === 'Rejected' ? 'danger' : 'neutral'}>{itemLabels[item.state] ?? item.state}</Status> }
export function PaymentStatus({ payment }: { payment: TabPayment }) { return <Status tone={payment.state === 'Approved' ? 'success' : payment.state === 'Pending' ? 'warning' : 'danger'}>{payment.state === 'Approved' ? 'Pagamento confirmado' : payment.state === 'Pending' ? 'Esperando confirmação' : 'Pagamento não confirmado'}</Status> }
export function Payments({ tab, client = false }: { tab: Tab; client?: boolean }) {
  return <section className="ux-panel"><h2>{client ? 'Seus pagamentos' : 'Pagamentos'}</h2>{!tab.payments.length && <p>Nenhum pagamento registrado.</p>}{tab.payments.map(payment => <article className="ux-list-row" key={payment.id}><div><strong>{paymentLabel(payment)} · {money(payment.amount)}</strong><small>{dateTime(payment.createdAtUtc)}</small><PaymentStatus payment={payment} />{payment.refunded > 0 && <small>Estornado: {money(payment.refunded)}</small>}</div>{!client && <Link className="ux-button secondary" to={payment.state === 'Approved' ? `/atendimento/comprovante/${tab.id}/${payment.id}` : `/atendimento/receber/${tab.id}?paymentId=${payment.id}`}>{payment.state === 'Approved' ? 'Ver comprovante' : 'Ver pagamento'}</Link>}</article>)}</section>
}
export const cartTotal = (products: CatalogItem[], cart: CartLine[]) => Math.round(cart.reduce((sum, row) => sum + (products.find(product => product.id === row.productId)?.salePrice ?? 0) * row.quantity, 0) * 100) / 100
export function CartReview({ products, cart, onChange, disabled }: { products: CatalogItem[]; cart: CartLine[]; onChange?: (cart: CartLine[]) => void; disabled?: boolean }) {
  const update = (id: string, quantity: number) => onChange?.(quantity > 0 ? cart.map(row => row.productId === id ? { ...row, quantity } : row) : cart.filter(row => row.productId !== id))
  return <section className="ux-panel lb-cart-review"><h2>Pedido</h2><p className="ux-note">Rascunho — ainda não registrado.</p>{cart.map(row => {
    const product = products.find(p => p.id === row.productId); const name = product?.shortName || product?.name || 'Produto indisponível'
    return <div className="lb-cart-line" key={row.productId}><strong>{row.quantity} × {name}</strong><strong>{money((product?.salePrice ?? 0) * row.quantity)}</strong>
      {onChange ? <div className="ux-quantity"><button type="button" aria-label={`Diminuir ${name} no resumo`} disabled={disabled} onClick={() => update(row.productId, row.quantity - 1)}><Icon name="minus" /></button><output>{row.quantity}</output><button type="button" aria-label={`Aumentar ${name} no resumo`} disabled={disabled || !product || row.quantity >= 999} onClick={() => update(row.productId, row.quantity + 1)}><Icon name="plus" /></button><button type="button" aria-label={`Remover ${name} do pedido`} disabled={disabled} onClick={() => update(row.productId, 0)}><Icon name="close" /></button></div> : <span>{row.quantity} unidades</span>}
      {onChange ? <details className="lb-cart-notes"><summary>{row.notes ? 'Editar observação' : 'Adicionar observação'}</summary><label className="ux-field">Observação para {name}<textarea maxLength={500} value={row.notes ?? ''} disabled={disabled} onChange={e => onChange(cart.map(item => item.productId === row.productId ? { ...item, notes: e.target.value } : item))} /></label></details> : row.notes && <p>{row.notes}</p>}
    </div>
  })}<p className="ux-total"><span>Total do pedido</span><strong>{money(cartTotal(products, cart))}</strong></p></section>
}
const searchText = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR').trim()
export function Products({ products, cart, onChange, disabled, client = false, onAdd, onRemove, canRemove, canAdd, variant = 'default' }: { products: CatalogItem[]; cart: CartLine[]; onChange: (next: CartLine[]) => void; disabled?: boolean; client?: boolean; onAdd?: (product: CatalogItem) => void; onRemove?: (product: CatalogItem) => void; canRemove?: (product: CatalogItem) => boolean; canAdd?: (product: CatalogItem) => boolean; variant?: 'default' | 'bar' }) {
  const [category, setCategory] = useState('Todos'); const [search, setSearch] = useState('')
  // The API filters sale availability. Stock is informational in both catalogs.
  const listed = products
  const hasFavorites = listed.some(product => product.favorite)
  const selectedCategory = (category === 'Favoritos' && !hasFavorites) || (!['Todos', 'Favoritos'].includes(category) && !listed.some(product => product.categoryName === category)) ? 'Todos' : category
  const categories = [...(hasFavorites ? ['Favoritos'] : []), 'Todos', ...new Set(listed.map(product => product.categoryName).filter(Boolean))]
  const visible = [...listed].sort((a, b) => a.displayOrder - b.displayOrder || a.name.localeCompare(b.name)).filter(product => (!search && selectedCategory === 'Favoritos' ? product.favorite : !search && !['Todos', 'Favoritos'].includes(selectedCategory) ? product.categoryName === selectedCategory : true) && searchText(`${product.name} ${product.shortName}`).includes(searchText(search)))
  const update = (productId: string, quantity: number) => onChange(quantity > 0 ? [...cart.filter(row => row.productId !== productId), { ...cart.find(row => row.productId === productId), productId, quantity }] : cart.filter(row => row.productId !== productId))
  return <section className={`lb-product-picker${variant === 'bar' && !client ? ' lb-bar-product-picker' : ''}`} aria-label="Escolher produtos"><label className="ux-search"><Icon name="search" /><input type="search" aria-label="Procurar produto" placeholder="Procurar produto" value={search} onChange={event => setSearch(event.target.value)} /></label><div className="ux-categories" aria-label="Categorias">{categories.map(value => <button type="button" className={selectedCategory === value ? 'selected' : ''} aria-pressed={selectedCategory === value} key={value} onClick={() => setCategory(value)}>{client && value === 'Favoritos' ? 'Destaques' : value}</button>)}</div><div className="ux-products">{visible.map(product => {
    const count = cart.find(row => row.productId === product.id)?.quantity ?? 0; const limit = onAdd ? Infinity : 999
    const name = product.shortName || product.name
    if (onAdd && variant === 'bar' && !client) return <article className={`ux-product lb-bar-product ${count > 0 ? 'in-cart' : ''}`} key={product.id}>
      <button type="button" className="ux-product-add lb-bar-product-add" aria-label={`Adicionar ${name} por ${money(product.salePrice)}`} disabled={disabled || canAdd?.(product) === false} onClick={() => onAdd(product)}>
        <strong>{name}</strong>
        <span className="lb-bar-product-price"><strong>{money(product.salePrice)}</strong><span className="ux-product-plus" aria-hidden="true"><Icon name="plus" size={20} /></span></span>
        <span className="lb-bar-product-meta"><span>{product.available == null ? 'Sem controle de estoque' : `Saldo: ${product.available.toLocaleString('pt-BR')}`}</span>{count > 0 && <output aria-label={`Quantidade de ${name}`} aria-live="polite">Na comanda: {count}</output>}</span>
      </button>
      {canAdd?.(product) === false && <span className="ux-note lb-bar-product-pending">Lançamento em conferência</span>}
    </article>
    if (onAdd) return <article className={`ux-product ${count > 0 ? 'in-cart' : ''}`} key={product.id}>
      <button type="button" className="ux-product-add" aria-label={`Adicionar ${name} por ${money(product.salePrice)}`} disabled={disabled || canAdd?.(product) === false} onClick={() => onAdd(product)}><div className="ux-product-art"><span className="lb-product-fallback"><Icon name={product.prepared ? 'orders' : 'sell'} size={48} /></span>{product.imageUrl && <img src={product.imageUrl} alt="" loading="lazy" referrerPolicy="no-referrer" onError={event => { event.currentTarget.hidden = true }} />}{count > 0 && <span className="ux-product-count" aria-hidden="true">{count}</span>}</div><strong>{name}</strong></button>
      <div className="lb-direct-price-row"><strong>{money(product.salePrice)}</strong><div className="lb-direct-stepper">{onRemove && <button type="button" className="lb-direct-minus" aria-label={`Retirar uma unidade de ${name}`} disabled={disabled || count <= 0 || !canRemove?.(product)} onClick={() => onRemove(product)}><Icon name="minus" size={18} /></button>}<button type="button" className="ux-product-plus lb-direct-plus" aria-label={`Adicionar uma unidade de ${name}`} disabled={disabled || canAdd?.(product) === false} onClick={() => onAdd(product)}><Icon name="plus" size={18} /></button></div></div>
      {canAdd?.(product) === false && <span className="ux-note">Lançamento em conferência</span>}
      <span className="ux-note lb-direct-stock">{product.available == null ? 'Sem controle de estoque' : `Saldo: ${product.available.toLocaleString('pt-BR')}`}</span>
      {count > 0 && <output className="lb-direct-count" aria-label={`Quantidade de ${name}`} aria-live="polite">Na comanda: {count}</output>}
    </article>
    return <article className={`ux-product ${count > 0 ? 'in-cart' : ''}`} key={product.id}><button type="button" className="ux-product-add" aria-label={`Adicionar ${name} por ${money(product.salePrice)}`} disabled={disabled || count >= limit} onClick={() => update(product.id, count + 1)}><div className="ux-product-art"><span className="lb-product-fallback"><Icon name={product.prepared ? 'orders' : 'sell'} size={48} /></span>{product.imageUrl && <img src={product.imageUrl} alt="" loading="lazy" referrerPolicy="no-referrer" onError={event => { event.currentTarget.hidden = true }} />}{product.prepared && <span className="ux-product-preparation"><Icon name="clock" size={14} />Preparado</span>}{count > 0 && <span className="ux-product-count" aria-hidden="true">{count}</span>}</div><strong>{name}</strong><span className="ux-product-price">{money(product.salePrice)}<span className="ux-product-plus"><Icon name="plus" size={18} /></span></span><span className="ux-note">{client ? 'Disponível' : product.available == null ? 'Sem controle de estoque' : `Saldo: ${product.available.toLocaleString('pt-BR')}`}</span></button>{count > 0 && <div className="ux-quantity"><button type="button" aria-label={`Retirar uma unidade de ${name}`} disabled={disabled} onClick={() => update(product.id, count - 1)}><Icon name="minus" /></button><output aria-label={`Quantidade de ${name}`} aria-live="polite">{count}</output><button type="button" aria-label={`Adicionar uma unidade de ${name}`} disabled={disabled || count >= limit} onClick={() => update(product.id, count + 1)}><Icon name="plus" /></button></div>}{count > 0 && <details className="lb-product-notes"><summary>Observação</summary><label className="ux-field">Observações para {name}<textarea maxLength={500} value={cart.find(row => row.productId === product.id)?.notes ?? ''} disabled={disabled} onChange={event => onChange(cart.map(row => row.productId === product.id ? { ...row, notes: event.target.value } : row))} placeholder="Ex.: Sem gelo" /></label></details>}</article>
  })}</div>{!visible.length && <Empty title={listed.length ? 'Nenhum produto nesta seleção' : 'Nenhum produto disponível'}><p>{listed.length ? 'Tente outro nome ou veja todos os produtos.' : client ? 'O cardápio está indisponível no momento. Peça ajuda à equipe no balcão.' : 'Confira os produtos marcados como disponíveis para venda.'}</p>{listed.length > 0 && <button type="button" className="ux-button secondary" onClick={() => { setSearch(''); setCategory('Todos') }}>Mostrar todos os produtos</button>}</Empty>}</section>
}
