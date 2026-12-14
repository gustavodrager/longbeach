import { apiFetch } from '../../lib/http'
import { useBarCommand, useBarData } from '../attendance/api'

export type ChecklistEntry = { id: string; title: string; checked: boolean; checkedBy?: string | null; checkedAtUtc?: string | null }
export type Checklist = { date: string; items: ChecklistEntry[] }
const call = (path: string, method: 'POST' | 'PUT' | 'DELETE', body?: unknown) =>
  apiFetch<Checklist>(`/api/v1/bar/checklist${path}`, { method, ...(body ? { body: JSON.stringify(body) } : {}) })

export function useChecklist(enabled = true) {
  const query = useBarData<Checklist>('/checklist', enabled)
  const command = useBarCommand()
  async function run(work: () => Promise<Checklist>, message?: string) {
    const result = await command.run(work)
    // A refused change usually means the screen is old: the day turned or someone else edited the list.
    if (!result.ok) void query.refetch()
    else if (message) command.setMessage(message)
    return result.ok
  }
  return {
    query, command,
    check: (entry: ChecklistEntry, checked: boolean) => run(() => call(`/items/${entry.id}/check`, 'PUT', { date: query.data?.date, checked })),
    add: (id: string, title: string) => run(() => call('/items', 'POST', { id, title }), 'Item adicionado.'),
    remove: (entry: ChecklistEntry) => run(() => call(`/items/${entry.id}`, 'DELETE'), 'Item removido.'),
  }
}
