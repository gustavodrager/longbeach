import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { AuthContext, type AuthContextValue } from '../auth/authContext'
import type { AuthUser, UserRole } from '../auth/types'
import { PublicSitePage } from './PublicSitePage'
import { siteContact } from './siteContent'

const clients: QueryClient[] = []
const routers: ReturnType<typeof createMemoryRouter>[] = []
function mount(user: AuthUser | null = null, state?: unknown) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } }); clients.push(client)
  const auth: AuthContextValue = { user, signIn: vi.fn(), signInWithGoogle: vi.fn(), isBootstrapping: false, signOut: vi.fn(), changePassword: vi.fn(), completeFirstAccessWithGoogle: vi.fn() }
  const router = createMemoryRouter([
    { path: '/visitante', element: <PublicSitePage /> },
    { path: '/login', element: <h1>Acesso à conta</h1> },
  ], { initialEntries: [{ pathname: '/visitante', state }] }); routers.push(router)
  render(<QueryClientProvider client={client}><AuthContext.Provider value={auth}><RouterProvider router={router} /></AuthContext.Provider></QueryClientProvider>)
  return router
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
const account = (role: UserRole, extra: Partial<AuthUser> = {}): AuthUser => ({ id: 'u', name: 'Pessoa', email: 'p@example.invalid', roles: [role], permissions: [], ...extra })

const agenda = {
  updatedAtUtc: '2026-12-15T19:00:00Z', today: '2026-12-15', days: [
    { date: '2026-12-15', courts: [
      { name: 'Quadra 1', sport: 'A confirmar', status: 'open', openingTime: '08:00', closingTime: '22:00', rental: { hourlyAmount: 100, weekendPackageAmount: 800, weekendPackageHours: 8, weekendPackageLatestEndTime: '22:00' }, segments: [{ start: '16:45', end: '18:00', state: 'free' }, { start: '18:00', end: '20:00', state: 'class' }, { start: '20:00', end: '22:00', state: 'free' }] },
      { name: 'Quadra 2', sport: 'Futevôlei', status: 'pending', openingTime: '08:00', closingTime: '22:00', segments: [] }] },
    { date: '2026-12-16', courts: [{ name: 'Quadra 1', sport: 'Futevôlei', status: 'open', openingTime: '08:00', closingTime: '22:00', segments: [{ start: '08:00', end: '22:00', state: 'free' }] }] }] }
const classes = { updatedAtUtc: '', classes: [
  { weekDay: 2, startTime: '19:00', endTime: '20:00', sport: 'Futevôlei', court: 'Quadra 1', personal: false, openSpots: 3, full: false },
  { weekDay: 2, startTime: '07:30', endTime: '08:30', sport: 'Futevôlei', court: 'Quadra 1', personal: true, openSpots: 0, full: true },
  { weekDay: 0, startTime: '09:00', endTime: '10:00', sport: 'Futevôlei', court: 'Quadra 1', personal: false, openSpots: null, full: false }] }
const menu = { updatedAtUtc: '', categories: [{ name: 'Bebidas', items: [{ name: 'Água de coco', price: 9, unit: 'un' }] }] }

function route(overrides: Record<string, () => Response> = {}) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async input => {
    const url = String(input)
    const key = Object.keys(overrides).find(k => url.includes(k))
    if (key) return overrides[key]()
    if (url.includes('/public/agenda')) return json(agenda)
    if (url.includes('/public/classes')) return json(classes)
    if (url.includes('/public/bar-menu')) return json(menu)
    return json({ googleClientId: null, clientRegistrationEnabled: false })
  })
}
afterEach(() => { cleanup(); routers.splice(0).forEach(router => router.dispose()); clients.splice(0).forEach(client => client.clear()); vi.restoreAllMocks() })

it('mostra o que está livre hoje, as aulas com vagas e os preços do bar, sem enviar credenciais', async () => {
  const fetch = route(); mount()
  expect(screen.getByRole('heading', { name: 'Bora jogar?', level: 1 })).toBeInTheDocument()
  const today = (await screen.findByRole('heading', { name: /Livre hoje/ })).parentElement!
  expect(await within(today).findByText('16:45')).toBeInTheDocument()
  expect(within(today).getByText('1 h 15 min livres')).toBeInTheDocument()
  expect(within(today).getByText(/Agenda em conferência/)).toBeInTheDocument()

  const week = await screen.findByRole('region', { name: /Terça/ })
  expect(within(week).getByText('3 vagas')).toBeInTheDocument()
  expect(within(week).getByText('Turma cheia')).toBeInTheDocument()
  expect(within(week).getByText('hoje')).toBeInTheDocument()
  expect(await screen.findByText('Vagas: consulte')).toBeInTheDocument()
  expect(await screen.findByText('R$ 9,00')).toBeInTheDocument()

  const publicCalls = fetch.mock.calls.filter(([url]) => String(url).includes('/public/'))
  expect(publicCalls.map(([url]) => String(url).split('/public/')[1]).sort()).toEqual(['agenda?days=7', 'bar-menu', 'classes'])
  expect(publicCalls.every(([, init]) => init?.credentials === 'omit' && !init?.method && !(init?.headers as Record<string, string>)?.Authorization)).toBe(true)
})

it('troca o dia da agenda e anuncia o dia escolhido', async () => {
  route(); mount()
  const group = await screen.findByRole('group', { name: 'Escolha o dia' })
  await userEvent.setup().click(within(group).getByRole('button', { name: /Qua/ }))
  expect(await screen.findByText('quarta, 16/12', { selector: '.pub-day-title' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: /Qua/ })).toHaveAttribute('aria-pressed', 'true')
})

it('uma seção que falha não derruba as outras e pode ser tentada de novo', async () => {
  let fail = true
  route({ '/public/bar-menu': () => fail ? json({}, 500) : json(menu) })
  mount()
  const alert = await screen.findByRole('alert', {}, { timeout: 4000 }) // a consulta tenta mais uma vez antes de avisar
  expect(alert).toHaveTextContent('Não foi possível carregar o cardápio agora.')
  expect((await screen.findAllByText('16:45')).length).toBeGreaterThan(0)
  fail = false
  await userEvent.setup().click(within(alert).getByRole('button', { name: 'Tentar de novo' }))
  expect(await screen.findByText('R$ 9,00')).toBeInTheDocument()
})

it('com WhatsApp cadastrado oferece reservar a quadra e pedir aula experimental pelo WhatsApp', async () => {
  route(); mount()
  await screen.findAllByText('16:45')
  const reserve = screen.getAllByRole('link', { name: /Reservar/ })
  expect(reserve.length).toBeGreaterThan(0)
  for (const link of reserve) expect(link.getAttribute('href')).toMatch(/^https:\/\/wa\.me\/5513997530085\?text=/)
  expect(await screen.findByRole('link', { name: /Pedir uma aula experimental/ })).toHaveAttribute('href', expect.stringMatching(/^https:\/\/wa\.me\/5513997530085\?text=/))
  expect(screen.queryByText(/Para reservar um horário livre/i)).not.toBeInTheDocument()
})

it('sem WhatsApp cadastrado não oferece link de reserva, só orienta falar com a equipe', async () => {
  const original = siteContact.whatsapp
  siteContact.whatsapp = ''
  try {
    route(); mount()
    await screen.findAllByText('16:45')
    expect(screen.queryByRole('link', { name: /Reservar/ })).not.toBeInTheDocument()
    expect(screen.getAllByText(/fale com a equipe/i).length).toBeGreaterThan(0)
  } finally {
    siteContact.whatsapp = original
  }
})

it('mostra endereço com link do mapa e Instagram no rodapé', async () => {
  route(); mount()
  await screen.findAllByText('16:45')
  const address = screen.getByRole('link', { name: /Av\. Ecológica Yolanda da Trentine Giuffrida, 295/ })
  expect(address).toHaveAttribute('href', 'https://share.google/SyBFZFZD5spucszsv')
  expect(screen.getByRole('link', { name: '@longbeach_arena' })).toHaveAttribute('href', 'https://instagram.com/longbeach_arena')
})

it('visitante entra pelo cabeçalho e o retorno ao login é preservado', async () => {
  route()
  const state = { from: { pathname: '/agenda' } }
  const router = mount(null, state)
  await userEvent.setup().click(screen.getAllByRole('link', { name: 'Entrar' })[0])
  await screen.findByRole('heading', { name: 'Acesso à conta' })
  expect(router.state.location.pathname).toBe('/login'); expect(router.state.location.state).toEqual(state)
})

it('oferece criar conta somente quando o cadastro está realmente disponível', async () => {
  route({ '/auth/options': () => json({ googleClientId: 'g', clientRegistrationEnabled: true }) }); mount()
  expect(await screen.findByRole('link', { name: 'Criar conta' })).toHaveAttribute('href', '/login?cadastro=cliente')
})

it.each([
  { role: 'Manager' as const, permissions: [], extra: {}, label: 'Área de trabalho', to: '/' },
  { role: 'Teacher' as const, permissions: [], extra: {}, label: 'Área de trabalho', to: '/professor' },
  { role: 'Student' as const, permissions: [], extra: {}, label: 'Minha conta', to: '/conta' },
  { role: 'Operations' as const, permissions: ['bar:sales:operate'], extra: { requiresFirstAccess: true }, label: 'Concluir acesso', to: '/primeiro-acesso' },
])('quem já tem sessão vê uma única entrada para $role: $label', ({ role, permissions, extra, label, to }) => {
  route(); mount(account(role, { permissions, ...extra }))
  const links = screen.getAllByRole('link', { name: label })
  expect(links[0]).toHaveAttribute('href', to)
  expect(screen.queryByRole('link', { name: 'Entrar' })).not.toBeInTheDocument()
})

it('mostra os valores de locação do cadastro, a mensalidade das aulas e esconde o esporte "A confirmar"', async () => {
  route(); mount()
  const rental = await screen.findByLabelText('Valores da locação da quadra')
  expect(within(rental).getByText('R$ 100 por hora')).toBeInTheDocument()
  expect(within(rental).getByText('R$ 800 por 8 h')).toBeInTheDocument()
  expect(within(rental).getByText('saída até 22h')).toBeInTheDocument()
  const prices = await screen.findByLabelText('Mensalidade das aulas')
  expect(within(prices).getByText('R$ 150')).toBeInTheDocument()
  expect(within(prices).getByText('R$ 250')).toBeInTheDocument()
  expect(within(prices).getAllByText(/por mês, por aluno/)).toHaveLength(2)
  expect(within(prices).getByText('Uma aula por semana.')).toBeInTheDocument()
  expect(screen.queryByText('A confirmar', { selector: '.pub-court-head span' })).not.toBeInTheDocument()
})

it('sem valor de locação no cadastro, não mostra bloco de preços da quadra', async () => {
  const noRental = { ...agenda, days: agenda.days.map(day => ({ ...day, courts: day.courts.map(court => ({ ...court, rental: null })) })) }
  route({ '/public/agenda': () => json(noRental) }); mount()
  await screen.findAllByText('16:45')
  expect(screen.queryByLabelText('Valores da locação da quadra')).not.toBeInTheDocument()
})

it('com uma quadra só, escreve "Quadra" e não "Quadra 1" na agenda, nas aulas e na mensagem de reserva', async () => {
  const one = { ...agenda, days: agenda.days.map(day => ({ ...day, courts: day.courts.slice(0, 1) })) }
  route({ '/public/agenda': () => json(one) }); mount()
  await screen.findAllByText('16:45')
  expect(document.body).not.toHaveTextContent('Quadra 1')
  expect(screen.getAllByRole('heading', { name: 'Quadra', level: 3 }).length).toBeGreaterThan(0)
  const messages = screen.getAllByRole('link', { name: /Reservar/ }).map(link => decodeURIComponent(link.getAttribute('href')!))
  expect(messages.some(message => /reservar a Quadra,/.test(message))).toBe(true)
  expect(messages.some(message => /Quadra 1/.test(message))).toBe(false)
})

it('com duas quadras ou nome próprio, mantém os nomes como cadastrados', async () => {
  route(); mount()
  await screen.findAllByText('16:45')
  expect(screen.getAllByText('Quadra 1').length).toBeGreaterThan(0)
  expect(screen.getAllByText('Quadra 2').length).toBeGreaterThan(0)
})
