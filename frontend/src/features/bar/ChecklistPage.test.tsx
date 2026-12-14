import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { ChecklistPage } from './ChecklistPage'
import { ChecklistCard } from './ChecklistCard'
import type { Checklist } from './useChecklist'

const auth = vi.hoisted(() => ({ owner: false }))
vi.mock('../auth/authContext', () => ({ useAuth: () => ({ user: { id: 'bar-test', roles: ['Manager'], canManageStaff: auth.owner } }) }))
const list = (): Checklist => ({ date: '2026-12-14', items: [
  { id: '11111111-1111-1111-1111-111111111111', title: 'Varrer a arena', checked: false },
  { id: '22222222-2222-2222-2222-222222222222', title: 'Contar o estoque', checked: true, checkedBy: 'Pessoa Teste', checkedAtUtc: '2026-12-14T12:00:00Z' },
] })
function server(status = 200) {
  let saved = list()
  const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input)
    if (init?.method && init.method !== 'GET') {
      if (status !== 200) return new Response(JSON.stringify({ message: 'O dia mudou. Atualize a lista antes de marcar.' }), { status })
      const body = init.body ? JSON.parse(String(init.body)) : null
      if (init.method === 'PUT') saved = { ...saved, items: saved.items.map(item => url.includes(item.id) ? { ...item, checked: body.checked, checkedBy: body.checked ? 'Eu' : null } : item) }
      if (init.method === 'POST') saved = { ...saved, items: [...saved.items, { id: body.id, title: body.title, checked: false }] }
      if (init.method === 'DELETE') saved = { ...saved, items: saved.items.filter(item => !url.includes(item.id)) }
    }
    return new Response(JSON.stringify(saved))
  })
  const calls = (method: string) => fetch.mock.calls.filter(([, init]) => init?.method === method).map(([url, init]) => ({ url: String(url), body: init!.body ? JSON.parse(String(init!.body)) : null }))
  return { calls }
}
const wrap = (node: React.ReactNode) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter>{node}</MemoryRouter></QueryClientProvider>)
afterEach(() => { vi.restoreAllMocks(); auth.owner = false; localStorage.clear() })

it('deixa a equipe do bar somente marcar e desmarcar', async () => {
  const { calls } = server(); const user = userEvent.setup(); wrap(<ChecklistPage />)
  expect(await screen.findByText('1 de 2 feitos')).toBeInTheDocument()
  expect(screen.getByText(/Pessoa Teste/)).toBeInTheDocument()
  expect(screen.queryByLabelText('Novo item')).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /Remover/ })).not.toBeInTheDocument()
  await user.click(screen.getByRole('checkbox', { name: /Varrer a arena/ }))
  expect(await screen.findByText('2 de 2 feitos')).toBeInTheDocument()
  await user.click(screen.getByRole('checkbox', { name: /Contar o estoque/ }))
  expect(await screen.findByText('1 de 2 feitos')).toBeInTheDocument()
  expect(calls('PUT').map(call => call.body)).toEqual([{ date: '2026-12-14', checked: true }, { date: '2026-12-14', checked: false }])
})

it('permite aos donos adicionar e remover itens, com confirmação', async () => {
  auth.owner = true
  const { calls } = server(); const user = userEvent.setup(); wrap(<ChecklistPage />)
  await user.type(await screen.findByLabelText('Novo item'), '  Limpar banheiro  ')
  await user.click(screen.getByRole('button', { name: 'Adicionar item' }))
  expect(await screen.findByRole('checkbox', { name: /Limpar banheiro/ })).toBeInTheDocument()
  expect(calls('POST')[0].body.title).toBe('Limpar banheiro')
  await user.click(screen.getByRole('button', { name: 'Remover Varrer a arena' }))
  expect(calls('DELETE')).toHaveLength(0)
  await user.click(screen.getByRole('button', { name: 'Confirmar remoção' }))
  await waitFor(() => expect(screen.queryByRole('checkbox', { name: /Varrer a arena/ })).not.toBeInTheDocument())
  expect(calls('DELETE')).toHaveLength(1)
})

it('mostra o motivo quando a marcação é recusada', async () => {
  server(409); const user = userEvent.setup(); wrap(<ChecklistPage />)
  await user.click(await screen.findByRole('checkbox', { name: /Varrer a arena/ }))
  expect(await screen.findByRole('alert')).toHaveTextContent('O dia mudou')
  expect(screen.getByRole('checkbox', { name: /Varrer a arena/ })).not.toBeChecked()
})

it('mostra no card somente o que falta e avisa quando tudo foi feito', async () => {
  server(); const user = userEvent.setup(); wrap(<ChecklistCard />)
  expect(await screen.findByRole('link', { name: '1 de 2 feitos · Abrir' })).toHaveAttribute('href', '/bar/checklist')
  expect(screen.queryByRole('checkbox', { name: 'Contar o estoque' })).not.toBeInTheDocument()
  await user.click(screen.getByRole('checkbox', { name: 'Varrer a arena' }))
  expect(await screen.findByText('Tudo feito hoje.')).toBeInTheDocument()
})

it('deixa recolher o card e lembra durante o dia', async () => {
  server(); const user = userEvent.setup(); const view = wrap(<ChecklistCard />)
  await user.click(await screen.findByRole('button', { name: 'Recolher tarefas' }))
  expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
  view.unmount(); wrap(<ChecklistCard />)
  await user.click(await screen.findByRole('button', { name: 'Mostrar a tarefa que falta' }))
  expect(screen.getByRole('checkbox', { name: 'Varrer a arena' })).toBeInTheDocument()
})
