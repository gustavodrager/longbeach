import type { PublicCourtAgenda, SegmentState } from './publicApi'
import { duration, freeWindows, spoken } from './publicFormat'
import { siteContact, whatsappLink } from './siteContent'

const stateName: Record<SegmentState, string> = { free: 'Livre', class: 'Aula', reserved: 'Reservado', blocked: 'Indisponível' }
const minutes = (time: string) => { const [h, m] = time.split(':').map(Number); return h * 60 + m }

export function Legend() {
  return <ul className="pub-legend" aria-label="Legenda da agenda">
    {(Object.keys(stateName) as SegmentState[]).map(state => <li key={state}><i className={`pub-swatch pub-${state}`} aria-hidden="true" />{stateName[state]}</li>)}
  </ul>
}

/** Barra do expediente da quadra. É só leitura visual: a mesma informação vem em texto logo abaixo. */
function Track({ court }: { court: PublicCourtAgenda }) {
  const open = minutes(court.openingTime), close = Math.min(minutes(court.closingTime), 1440), span = Math.max(close - open, 1)
  const ticks: number[] = []
  for (let hour = Math.ceil(open / 120) * 2; hour * 60 < close; hour += 2) if (hour * 60 > open) ticks.push(hour)
  return <div className="pub-track" aria-hidden="true">
    <div className="pub-bar">
      {court.segments.map(segment => {
        const left = (minutes(segment.start) - open) / span * 100, width = (minutes(segment.end) - minutes(segment.start)) / span * 100
        return <span key={segment.start + segment.state} className={`pub-seg pub-${segment.state}`} style={{ left: `${left}%`, width: `${width}%` }} />
      })}
    </div>
    <div className="pub-ticks">
      {ticks.map(hour => <span key={hour} style={{ left: `${(hour * 60 - open) / span * 100}%` }}>{hour}h</span>)}
    </div>
  </div>
}

type Props = { court: PublicCourtAgenda; dateLabel: string; limit?: number }

export function CourtTimeline({ court, dateLabel, limit }: Props) {
  const windows = freeWindows(court.segments)
  const shown = limit ? windows.slice(0, limit) : windows
  return <section className="pub-court" aria-label={`${court.name}, ${dateLabel}`}>
    <header className="pub-court-head">
      <h3>{court.name}</h3>
      {court.sport && <span>{court.sport}</span>}
      <span className="pub-hours">Funciona das {spoken(court.openingTime)} às {spoken(court.closingTime)}</span>
    </header>
    {court.status === 'maintenance' && <p className="pub-note">Quadra fechada para manutenção.</p>}
    {court.status === 'pending' && <p className="pub-note">Agenda em conferência. Fale com a equipe para saber os horários livres.</p>}
    {court.status === 'open' && <>
      <Track court={court} />
      {windows.length === 0
        ? <p className="pub-note">Sem horário livre {dateLabel.startsWith('Hoje') ? 'pelo resto do dia' : 'neste dia'}.</p>
        : <ul className="pub-free" aria-label="Horários livres">
          {shown.map(window => {
            const link = whatsappLink(siteContact, `Olá! Quero reservar a ${court.name}, ${dateLabel}, das ${spoken(window.start)} às ${spoken(window.end)}.`)
            return <li key={window.start}>
              <span className="pub-free-time"><b>{window.start}</b>–<b>{window.end}</b></span>
              <span className="pub-free-length">{duration(window.start, window.end)} livres</span>
              {link && <a className="pub-reserve" href={link} target="_blank" rel="noopener noreferrer">Reservar<span className="pub-sr"> {window.start} às {window.end}, abre o WhatsApp</span></a>}
            </li>
          })}
          {limit && windows.length > limit && <li className="pub-more">e mais {windows.length - limit} {windows.length - limit === 1 ? 'horário' : 'horários'} livres</li>}
        </ul>}
    </>}
  </section>
}
