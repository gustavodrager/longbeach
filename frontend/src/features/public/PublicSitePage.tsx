import { useEffect } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link, useLocation } from 'react-router-dom'
import { getSignInOptions } from '../auth/authApi'
import { useAuth } from '../auth/authContext'
import { hasWorkArea, workHome } from '../auth/access'
import { getPublicAgenda, getPublicClasses, getPublicMenu } from './publicApi'
import { dayOf, dayShort, dayTitle } from './publicFormat'
import { siteContact, whatsappLink } from './siteContent'
import { AgendaSection } from './AgendaSection'
import { ClassesSection } from './ClassesSection'
import { CourtTimeline, Legend } from './CourtTimeline'
import { MenuSection } from './MenuSection'
import { QueryState } from './QueryState'
import './public-site.css'

const TITLE = 'Long Beach Arena — futevôlei, aulas e bar'
const DESCRIPTION = 'Veja os horários livres da quadra, as aulas da semana e os preços do bar da Long Beach Arena.'

function usePageMeta() {
  useEffect(() => {
    const previousTitle = document.title
    const meta = document.querySelector('meta[name="description"]')
    const previousDescription = meta?.getAttribute('content') ?? null
    document.title = TITLE
    meta?.setAttribute('content', DESCRIPTION)
    return () => { document.title = previousTitle; if (previousDescription !== null) meta?.setAttribute('content', previousDescription) }
  }, [])
}

const refresh = { staleTime: 30_000, refetchInterval: 60_000, retry: 1 } as const

export function PublicSitePage() {
  usePageMeta()
  const { user } = useAuth()
  const location = useLocation()
  const agenda = useQuery({ queryKey: ['public', 'agenda'], queryFn: ({ signal }) => getPublicAgenda(signal), ...refresh })
  const classes = useQuery({ queryKey: ['public', 'classes'], queryFn: ({ signal }) => getPublicClasses(signal), ...refresh })
  const menu = useQuery({ queryKey: ['public', 'menu'], queryFn: ({ signal }) => getPublicMenu(signal), ...refresh, refetchInterval: 120_000 })
  const options = useQuery({ queryKey: ['sign-in-options'], queryFn: getSignInOptions, retry: false, staleTime: 0, enabled: !user })

  const canRegister = !user && !options.isError && Boolean(options.data?.localRegistrationEnabled || (options.data?.googleClientId && options.data.clientRegistrationEnabled))
  const needsFirstAccess = Boolean(user?.requiresFirstAccess)
  const entryTo = !user ? '/login' : needsFirstAccess ? '/primeiro-acesso' : workHome(user)
  const entryLabel = !user ? 'Entrar' : needsFirstAccess ? 'Concluir acesso' : hasWorkArea(user) ? 'Área de trabalho' : 'Minha conta'

  const today = agenda.data?.days[0]
  const todayTitle = agenda.data && today ? dayTitle(today.date, agenda.data.today) : ''
  const reserve = whatsappLink(siteContact, 'Olá! Quero reservar a quadra.')

  return <div className="pub">
    <a className="pub-skip" href="#agenda">Ir para a agenda</a>
    <header className="pub-header">
      <Link to="/visitante" className="pub-brand" aria-label="Long Beach Arena, início">
        <img src="/prototype-assets/logo-symbol.svg" alt="" width="40" height="40" />
      </Link>
      <nav aria-label="Seções do site">
        <a href="#agenda">Agenda</a><a href="#aulas">Aulas</a><a href="#bar">Bar</a>
      </nav>
      <Link className="pub-enter" to={entryTo} state={location.state}>{entryLabel}</Link>
    </header>

    <main>
      <section className="pub-hero" aria-labelledby="pub-title">
        <h1 id="pub-title">Bora jogar?</h1>
        <p className="pub-lead">Futevôlei na areia. Veja o que está livre hoje, as aulas da semana e os preços do bar.</p>
        <div className="pub-actions">
          <a className="pub-action pub-action-ink" href="#agenda">Ver a agenda da semana</a>
          {reserve && <a className="pub-action pub-action-line" href={reserve} target="_blank" rel="noopener noreferrer">Reservar pelo WhatsApp<span className="pub-sr"> (abre o WhatsApp)</span></a>}
        </div>
        <div className="pub-today pub-dark">
          <h2>Livre hoje{today && <span>{dayShort(today.date)}</span>}</h2>
          <QueryState pending={agenda.isPending} error={agenda.isError} onRetry={() => void agenda.refetch()} what="os horários de hoje">
            {today && (today.courts.length === 0 ? <p className="pub-note">Nenhuma quadra cadastrada.</p> : <>
              <div className="pub-courts">{today.courts.map(court => <CourtTimeline key={court.name} court={court} dateLabel={todayTitle} limit={4} />)}</div>
              <Legend />
            </>)}
          </QueryState>
        </div>
      </section>

      <section id="agenda" className="pub-section" aria-labelledby="pub-agenda-title">
        <div className="pub-wrap">
          <h2 id="pub-agenda-title">Agenda da arena</h2>
          <p className="pub-intro">Quadra livre, aula, reservado ou indisponível, dia a dia. Atualiza sozinha enquanto a página está aberta.</p>
          <QueryState pending={agenda.isPending} error={agenda.isError} onRetry={() => void agenda.refetch()} what="a agenda">
            {agenda.data && <AgendaSection agenda={agenda.data} />}
          </QueryState>
        </div>
      </section>

      <section id="aulas" className="pub-section pub-dark" aria-labelledby="pub-classes-title">
        <div className="pub-wrap">
          <h2 id="pub-classes-title">Aulas da semana</h2>
          <p className="pub-intro">Os horários de cada turma e as vagas que ainda estão livres.</p>
          <QueryState pending={classes.isPending} error={classes.isError} onRetry={() => void classes.refetch()} what="as aulas">
            {classes.data && <ClassesSection classes={classes.data.classes} todayWeekDay={agenda.data ? dayOf(agenda.data.today).weekDay : null} />}
          </QueryState>
        </div>
      </section>

      <section id="bar" className="pub-section" aria-labelledby="pub-bar-title">
        <div className="pub-wrap">
          <h2 id="pub-bar-title">Bar</h2>
          <p className="pub-intro">Preços do balcão.</p>
          <QueryState pending={menu.isPending} error={menu.isError} onRetry={() => void menu.refetch()} what="o cardápio">
            {menu.data && <MenuSection menu={menu.data} />}
          </QueryState>
        </div>
      </section>
    </main>

    <footer className="pub-footer pub-dark">
      <div className="pub-wrap">
        <img className="pub-footer-logo" src="/brand/longbeach-horizontal-fundo-escuro.svg" alt="Long Beach Arena" width="220" height="68" />
        <ul>
          {siteContact.address && <li>{siteContact.mapsUrl ? <a href={siteContact.mapsUrl} target="_blank" rel="noopener noreferrer">{siteContact.address}<span className="pub-sr"> (abre o mapa)</span></a> : siteContact.address}</li>}
          {siteContact.instagram && <li><a href={`https://instagram.com/${siteContact.instagram}`} target="_blank" rel="noopener noreferrer">@{siteContact.instagram}</a></li>}
          <li><Link to={entryTo} state={location.state}>{entryLabel === 'Entrar' ? 'Entrar na sua conta' : entryLabel}</Link></li>
          {canRegister && <li><Link to="/login?cadastro=cliente" state={location.state}>Criar conta</Link></li>}
        </ul>
      </div>
    </footer>
  </div>
}
