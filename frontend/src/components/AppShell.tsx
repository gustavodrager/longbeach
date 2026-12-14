import { useBarData, type PageResult, type Tab } from '../features/attendance/api'
import { barHome, canManageStaff, hasPermission, hasStaffScope, isManagement, profileLabel, profileRole, staffPathAllowed, workHome } from '../features/auth/access'
import { useEffect, useRef, useState } from 'react'
import { Link, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../features/auth/authContext'
import { useOperations } from '../features/operations/DemoDataProvider'
import { Logo } from './Logo'
import { NavigationIcon } from './NavigationIcon'
import { SectionNavigation } from './SectionNavigation'
import { attendantNavigation, barNavigation, barNavigationPath, destinationFor, routeMatches, visibleNavigation, type Destination } from './navigation'
import { ModalPanel, NavigationMemory } from './managementUi'
import './shell-navigation.css'
import './bar-shell.css'

function initials(name: string) { return name.split(' ').slice(0, 2).map(part => part[0]).join('').toUpperCase() }
export function AppShell({ demoMode = false }: { demoMode?: boolean }) {
  const { user, signOut } = useAuth()
  const { persistenceStatus, persistenceMessage, canRead, reload, refreshFailed } = useOperations()
  const location = useLocation()
  const [menuOpen, setMenuOpen] = useState(false)
  const mainRef = useRef<HTMLDivElement>(null)
  const has = (permission: string) => permission === 'portal:manage' ? Boolean(hasPermission(user,'students:write') && hasPermission(user,'projects:write')) : permission === 'session' ? Boolean(user) : demoMode || hasPermission(user, permission)
  const can = (item: Destination) => (demoMode || staffPathAllowed(user,item.href)) && (!item.kind || canRead(item.kind)) && (!item.permission || !demoMode && has(item.permission)) && (!item.anyPermission || !demoMode && item.anyPermission.some(has)) && (!item.owner || !demoMode && isManagement(user)) && (!item.staffOwner || !demoMode && canManageStaff(user)) && (!item.hideWith || demoMode || !has(item.hideWith))
  const management = visibleNavigation(can)
  const canManage = demoMode || (!hasStaffScope(user) ? isManagement(user) || profileRole(user) === 'Operations' : user!.staffAccess!.menus.some(menu => !menu.startsWith('bar.') && menu !== 'stock' && menu !== 'reports' && !menu.startsWith('teaching.')))
  const attendance = !demoMode && (location.pathname.startsWith('/atendimento') || location.pathname.startsWith('/bar'))
  const barPath = barNavigationPath(location.pathname)
  const barItems = barNavigation.filter(can)
  const attendants = barItems.filter(item => attendantNavigation.includes(item))
  const pendingOrders = useBarData<PageResult<Tab>>('/tabs?state=Orders&page=1&pageSize=1',attendance && has('bar:sales:read') && has('bar:sales:operate'))
  const orderBadge = pendingOrders.data && pendingOrders.data.total > 0 ? <span className="bar-menu-badge" aria-label={`${pendingOrders.data.total} ${pendingOrders.data.total === 1 ? 'comanda com pendências' : 'comandas com pendências'}`}>{pendingOrders.data.total}</span> : null
  const secondary = barItems.filter(item => !attendants.includes(item))
  // The wide header also shows the checklist and the shopping list; the phone bar has no room and keeps them under Mais.
  const header = barItems.filter(item => attendantNavigation.includes(item) || item.href === '/bar/checklist' || item.href === '/bar/lista-de-compras')
  const current = destinationFor(location.pathname, management)
  const modeAvailable = attendance && canManage
  // Without Bar management options or another area, the extra button only holds the account.
  const accountOnly = !secondary.length && !modeAvailable
  const moreLabel = accountOnly ? 'Conta' : 'Mais'
  const moreTitle = accountOnly ? 'Minha conta' : 'Mais opções do Bar'
  const moreIcon = accountOnly ? 'people' : 'menu'
  useEffect(() => { setMenuOpen(false); mainRef.current?.focus({ preventScroll: true }) }, [location.pathname])
  const modeLink = modeAvailable ? <Link className="shell-mode-link" to="/">Área de trabalho <span aria-hidden="true">→</span></Link> : null
  const nav = <nav aria-label={attendance ? 'Atendimento' : 'Área de trabalho'}>{(attendance ? barItems : management).map(item => {
    const active = attendance ? routeMatches(barPath, item.href) : current?.group.label === item.label
    return <Link key={item.label} to={item.href} className={'nav-item ' + (active ? 'is-active' : '')} aria-current={active ? 'page' : undefined}><NavigationIcon name={item.icon} /><span>{item.label}{attendance && item.href==='/atendimento/comandas' && orderBadge}</span></Link>
  })}</nav>
  const accountLinks = !demoMode && <nav className="shell-account-links" aria-label="Minha conta">{!hasStaffScope(user) && <Link to="/minha-area">Minha área</Link>}{profileRole(user) === 'Teacher' && <Link to={workHome(user)}>Minhas aulas</Link>}<Link to="/conta">Segurança</Link><button type="button" onClick={() => void signOut()}>Sair</button></nav>
  return <div className={'app-shell ' + (attendance ? 'app-shell-attendance' : 'app-shell-management')}>
    <NavigationMemory /><a className="skip-link" href="#conteudo">Ir para o conteúdo</a>
    {!attendance && <aside className="side-nav"><Logo showTagline={false} />{modeLink}{nav}
      {demoMode ? <div className="demo-mode-indicator" role="note">Modo de teste<span>{persistenceStatus === 'connected' ? 'Dados fictícios · PostgreSQL conectado' : 'Dados fictícios · salvos neste navegador'}</span></div> : <details className="shell-account"><summary><span className="avatar" aria-hidden="true">{initials(user?.name ?? 'LB')}</span><span><strong>Conta</strong><small>{user?.name} · {user?.staffAccess?.name || profileLabel(user)}</small></span></summary>{accountLinks}</details>}
    </aside>}
    <div className="app-main">
      {attendance && <header className="bar-workspace-header">
        <Link className="bar-workspace-brand" to={barHome(user) ?? workHome(user)} aria-label="Início do Bar"><Logo compact /><span>Bar</span></Link>
        <nav className="bar-workspace-navigation" aria-label="Atendimento">{header.map(item => <Link key={item.href} to={item.href} className={routeMatches(barPath, item.href) ? 'is-active' : undefined} aria-current={routeMatches(barPath, item.href) ? 'page' : undefined}><NavigationIcon name={item.icon} /><span>{item.label}{item.href === '/atendimento/comandas' && orderBadge}</span></Link>)}</nav>
        <button className={'bar-workspace-more' + (secondary.some(item => !header.includes(item) && routeMatches(barPath, item.href)) ? ' is-active' : '')} type="button" aria-label={moreTitle} aria-haspopup="dialog" aria-expanded={menuOpen} onClick={() => setMenuOpen(true)}><NavigationIcon name={moreIcon} /><span>{moreLabel}</span></button>
      </header>}
      <header className="mobile-header"><Link className="shell-brand-link" to={attendance ? barHome(user) ?? workHome(user) : demoMode ? '/' : workHome(user)} aria-label={attendance ? 'Início do atendimento' : 'Início da área de trabalho'}><Logo compact /></Link>{demoMode && <span className="demo-mode-mobile">Dados fictícios</span>}{!attendance && <button className="shell-menu-button" type="button" aria-expanded={menuOpen} aria-haspopup="dialog" onClick={() => setMenuOpen(true)}><NavigationIcon name="menu" /> Menu</button>}</header>
      {menuOpen && attendance && <ModalPanel title={moreTitle} onClose={() => setMenuOpen(false)} className="navigation-dialog shell-navigation-dialog bar-navigation-dialog"><p className="bar-workspace-user">{user?.name}<span>{user?.staffAccess?.name || profileLabel(user)}</span></p>{secondary.length > 0 && <nav aria-label="Gestão do Bar">{secondary.map(item => <Link key={item.href} to={item.href} aria-current={routeMatches(barPath, item.href) ? 'page' : undefined} onClick={() => setMenuOpen(false)}><NavigationIcon name={item.icon}/>{item.label}</Link>)}</nav>}{modeLink}{accountLinks}</ModalPanel>}
      {menuOpen && !attendance && <ModalPanel title="Menu da arena" onClose={() => setMenuOpen(false)} className="navigation-dialog shell-navigation-dialog">{modeLink}<nav aria-label="Áreas da arena">{management.map(group => group.children ? <details key={group.label} open={current?.group.label === group.label}><summary><NavigationIcon name={group.icon} />{group.label}</summary><div>{group.children.flatMap(child => [child, ...(child.related ?? [])].map(destination => <Link key={destination.href} to={destination.href} aria-current={current?.destination.href === destination.href ? 'page' : undefined} className={destination.href !== child.href ? 'navigation-related-link' : undefined} onClick={() => setMenuOpen(false)}>{destination.label}</Link>))}</div></details> : <Link key={group.href} to={group.href} aria-current={current?.group.href === group.href ? 'page' : undefined} onClick={() => setMenuOpen(false)}><NavigationIcon name={group.icon} />{group.label}</Link>)}</nav>{accountLinks}</ModalPanel>}
      {!attendance && location.pathname !== '/' && <div className="management-topbar"><nav className="shell-location" aria-label="Localização"><Link to="/">Início</Link>{current && current.group.href !== '/' && <><span aria-hidden="true">/</span><Link to={current.group.href}>{current.group.label}</Link>{current.group.children && current.destination.href !== current.group.href && <><span aria-hidden="true">/</span><strong>{current.destination.label}</strong></>}</>}{!current && <strong>{location.pathname === '/conta' ? 'Minha conta' : location.pathname === '/importacoes' ? 'Importações' : 'Área de trabalho'}</strong>}</nav></div>}
      {!attendance && current?.group.children && <SectionNavigation className="module-navigation" label={'Navegação de ' + current.group.label} items={current.group.children} activeHref={current.item.href} />}
      {!attendance && current?.item.related?.length ? <SectionNavigation className="related-navigation" label={'Seções de ' + current.item.label} items={[current.item, ...current.item.related]} activeHref={current.destination.href} /> : null}
      {(persistenceMessage && (persistenceStatus === 'error' || demoMode) || refreshFailed) && <div className={'persistence-banner ' + (refreshFailed ? 'warning' : persistenceStatus)} role={persistenceStatus === 'error' || refreshFailed ? 'alert' : 'status'}>{refreshFailed ? 'Não foi possível atualizar os dados. A última leitura foi preservada; confira a conexão e tente novamente.' : persistenceMessage}{(persistenceStatus === 'error' || refreshFailed) && <button type="button" onClick={() => void reload()}>Tentar novamente</button>}</div>}
      <div id="conteudo" ref={mainRef} tabIndex={-1} className="shell-content"><Outlet /></div>
    </div>
    {attendance && <nav className="bottom-nav bar-bottom-nav" style={{ gridTemplateColumns: `repeat(${Math.max(1, attendants.length + 1)}, minmax(0, 1fr))` }} aria-label="Atendimento para celular">{attendants.map(item => <Link key={item.label} to={item.href} className={routeMatches(barPath, item.href) ? 'is-active' : ''} aria-current={routeMatches(barPath, item.href) ? 'page' : undefined}><NavigationIcon name={item.icon} /><small>{item.label}{item.href==='/atendimento/comandas' && orderBadge}</small></Link>)}<button className={secondary.some(item=>routeMatches(barPath,item.href))?'is-active':undefined} type="button" aria-haspopup="dialog" aria-expanded={menuOpen} onClick={() => setMenuOpen(true)}><NavigationIcon name={moreIcon}/><small>{moreLabel}</small></button></nav>}
  </div>
}
