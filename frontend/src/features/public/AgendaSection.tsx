import { useState } from 'react'
import type { PublicAgenda } from './publicApi'
import { CourtTimeline, Legend, RentalPrices } from './CourtTimeline'
import { dayLabel, dayTitle } from './publicFormat'
import { siteContact } from './siteContent'

export function AgendaSection({ agenda }: { agenda: PublicAgenda }) {
  const [selected, setSelected] = useState(agenda.today)
  const day = agenda.days.find(item => item.date === selected) ?? agenda.days[0]
  const title = day ? dayTitle(day.date, agenda.today) : ''
  return <>
    <RentalPrices courts={agenda.days[0]?.courts ?? []} />
    <div className="pub-days" role="group" aria-label="Escolha o dia">
      {agenda.days.map(item => {
        const label = dayLabel(item.date, agenda.today)
        return <button key={item.date} type="button" className="pub-day" aria-pressed={item.date === day?.date} onClick={() => setSelected(item.date)}>
          <span>{label.top}</span><small>{label.bottom}</small>
        </button>
      })}
    </div>
    {day && <div>
      <p className="pub-day-title" aria-live="polite">{title}</p>
      <Legend />
      {day.courts.length === 0 ? <p className="pub-note">Nenhuma quadra cadastrada para este dia.</p>
        : <div className="pub-courts">{day.courts.map(court => <CourtTimeline key={court.name} court={court} dateLabel={title} />)}</div>}
      {!siteContact.whatsapp && <p className="pub-note">Para reservar um horário livre, fale com a equipe na arena.</p>}
    </div>}
  </>
}
