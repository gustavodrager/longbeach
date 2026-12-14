import { classTeacherNames } from './classTeachers'
import type { TeamMember } from '../operations/DemoDataProvider'

const team = [{ id: 'a', name: 'João' }, { id: 'b', name: 'Enzo' }] as TeamMember[]

it('lista um ou dois professores, sem inventar o que não está na equipe', () => {
  expect(classTeacherNames({ teacherId: 'a' }, team)).toBe('João')
  expect(classTeacherNames({ teacherId: 'a', secondTeacherId: 'b' }, team)).toBe('João e Enzo')
  expect(classTeacherNames({ teacherId: 'a', secondTeacherId: '' }, team)).toBe('João')
  expect(classTeacherNames({ teacherId: 'x' }, team)).toBe('')
})
