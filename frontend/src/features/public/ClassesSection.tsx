import type { PublicClass } from './publicApi'
import { weekOrder, weekdayNames } from './publicFormat'
import { siteContact, whatsappLink } from './siteContent'

function Spots({ lesson }: { lesson: PublicClass }) {
  if (lesson.openSpots === null) return <span className="pub-spots pub-spots-ask">Vagas: consulte</span>
  if (lesson.full) return <span className="pub-spots pub-spots-full">Turma cheia</span>
  return <span className="pub-spots pub-spots-open">{lesson.openSpots} {lesson.openSpots === 1 ? 'vaga' : 'vagas'}</span>
}

export function ClassesSection({ classes, todayWeekDay }: { classes: PublicClass[]; todayWeekDay: number | null }) {
  const days = weekOrder.map(weekDay => ({ weekDay, lessons: classes.filter(lesson => lesson.weekDay === weekDay) })).filter(day => day.lessons.length > 0)
  const trial = whatsappLink(siteContact, 'Olá! Quero fazer uma aula experimental.')
  if (days.length === 0) return <p className="pub-note">As turmas da semana serão publicadas em breve. Fale com a equipe para saber os horários.</p>
  return <>
    <div className="pub-week">
      {days.map(({ weekDay, lessons }) => <section key={weekDay} className="pub-weekday" aria-labelledby={`pub-wd-${weekDay}`}>
        <h3 id={`pub-wd-${weekDay}`}>{weekdayNames[weekDay]}{weekDay === todayWeekDay && <em>hoje</em>}</h3>
        <ul>
          {lessons.map(lesson => <li key={`${lesson.startTime}-${lesson.court}`}>
            <span className="pub-class-time"><b>{lesson.startTime}</b>–{lesson.endTime}</span>
            <span className="pub-class-what">{lesson.personal ? 'Personal' : lesson.sport || 'Aula'}<small>{[lesson.personal ? lesson.sport : '', lesson.court].filter(Boolean).join(' · ')}</small></span>
            <Spots lesson={lesson} />
          </li>)}
        </ul>
      </section>)}
    </div>
    <p className="pub-after">{trial
      ? <a className="pub-action pub-action-gold" href={trial} target="_blank" rel="noopener noreferrer">Pedir uma aula experimental<span className="pub-sr"> pelo WhatsApp</span></a>
      : 'Para conhecer uma aula ou garantir sua vaga, fale com a equipe na arena.'}</p>
  </>
}
