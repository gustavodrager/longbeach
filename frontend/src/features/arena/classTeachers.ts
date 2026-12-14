import type { ArenaClass } from './types'
import type { TeamMember } from '../operations/DemoDataProvider'

/** Names of who teaches a class: one teacher, or two. */
export const classTeacherNames = (lesson: Pick<ArenaClass, 'teacherId' | 'secondTeacherId'>, team: TeamMember[]) =>
  [lesson.teacherId, lesson.secondTeacherId].map(id => id ? team.find(person => person.id === id)?.name : undefined).filter(Boolean).join(' e ')
