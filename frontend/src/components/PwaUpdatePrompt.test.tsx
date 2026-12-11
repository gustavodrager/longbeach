import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { PwaUpdatePrompt } from './PwaUpdatePrompt'

type Options = { onNeedReload?: () => void; onRegisteredSW?: (url: string, registration: { update: () => Promise<void>; waiting?: object }) => void }

const state = vi.hoisted(() => ({
  needRefresh: true,
  offlineReady: false,
  options: null as Options | null,
  setNeedRefresh: vi.fn(), setOfflineReady: vi.fn(), updateServiceWorker: vi.fn(),
  reloadAfterSessionRequests: vi.fn<() => Promise<void>>(), reloadPage: vi.fn(),
}))
vi.mock('virtual:pwa-register/react', () => ({ useRegisterSW: (options: Options) => {
  state.options = options
  return { needRefresh: [state.needRefresh, state.setNeedRefresh], offlineReady: [state.offlineReady, state.setOfflineReady], updateServiceWorker: state.updateServiceWorker }
} }))
vi.mock('../lib/sessionReload', () => ({ reloadAfterSessionRequests: state.reloadAfterSessionRequests, reloadPage: state.reloadPage }))

beforeEach(() => {
  state.needRefresh = true; state.offlineReady = false; state.options = null
  state.setNeedRefresh.mockReset(); state.setOfflineReady.mockReset(); state.updateServiceWorker.mockReset()
  state.reloadAfterSessionRequests.mockReset().mockResolvedValue(undefined); state.reloadPage.mockReset()
})
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks() })

it('mantém o aviso e a ação de ativar a atualização sem recarregar antes do controlling', () => {
  render(<PwaUpdatePrompt />)
  expect(screen.getByRole('status')).toHaveTextContent('Atualização disponível')
  fireEvent.click(screen.getByRole('button', { name: 'Atualizar agora' }))
  expect(state.updateServiceWorker).toHaveBeenCalledExactlyOnceWith(true)
  expect(state.reloadAfterSessionRequests).not.toHaveBeenCalled()
})

it('encaminha onNeedReload para a recarga coordenada com a sessão', async () => {
  render(<PwaUpdatePrompt />)
  await act(async () => { state.options?.onNeedReload?.() })
  expect(state.reloadAfterSessionRequests).toHaveBeenCalledTimes(1)
  expect(state.reloadPage).not.toHaveBeenCalled()
})

it('não duplica a recarga enquanto a primeira espera pela sessão', async () => {
  let finish!: () => void
  state.reloadAfterSessionRequests.mockReturnValueOnce(new Promise<void>(resolve => { finish = resolve }))
  render(<PwaUpdatePrompt />)
  await act(async () => {
    state.options?.onNeedReload?.(); state.options?.onNeedReload?.()
    fireEvent.click(screen.getByRole('button', { name: 'Atualizar agora' }))
  })
  expect(state.reloadAfterSessionRequests).toHaveBeenCalledTimes(1)
  expect(state.updateServiceWorker).not.toHaveBeenCalled()
  await act(async () => { finish() })
  expect(state.reloadPage).not.toHaveBeenCalled()
})

it('usa recarga normal uma vez quando o navegador recusa adquirir o lock', async () => {
  state.reloadAfterSessionRequests.mockRejectedValueOnce(new Error('Locks unavailable'))
  render(<PwaUpdatePrompt />)
  await act(async () => { state.options?.onNeedReload?.() })
  expect(state.reloadPage).toHaveBeenCalledTimes(1)
})

it('permite tentar a navegação novamente quando o worker já ativou e a primeira recarga foi cancelada', async () => {
  render(<PwaUpdatePrompt />)
  fireEvent.click(screen.getByRole('button', { name: 'Atualizar agora' }))
  expect(state.updateServiceWorker).toHaveBeenCalledExactlyOnceWith(true)
  await act(async () => { state.options?.onNeedReload?.() })
  expect(state.reloadAfterSessionRequests).toHaveBeenCalledTimes(1)
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Atualizar agora' })) })
  expect(state.reloadAfterSessionRequests).toHaveBeenCalledTimes(2)
  expect(state.updateServiceWorker).toHaveBeenCalledTimes(1)
  expect(state.reloadPage).not.toHaveBeenCalled()
})

it('mantém fechar aviso e a mensagem de aplicativo pronto', () => {
  state.needRefresh = false; state.offlineReady = true
  render(<PwaUpdatePrompt />)
  expect(screen.getByRole('status')).toHaveTextContent('Aplicativo pronto')
  expect(screen.queryByRole('button', { name: 'Atualizar agora' })).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Fechar aviso' }))
  expect(state.setNeedRefresh).toHaveBeenCalledWith(false)
  expect(state.setOfflineReady).toHaveBeenCalledWith(false)
})

it('procura versão nova ao voltar para o app e de hora em hora, só com a tela visível', async () => {
  vi.useFakeTimers()
  const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
  const update = vi.fn().mockResolvedValue(undefined)
  const { unmount } = render(<PwaUpdatePrompt />)
  await act(async () => { state.options?.onRegisteredSW?.('/sw.js', { update }) })
  expect(update).not.toHaveBeenCalled()

  fireEvent(document, new Event('visibilitychange'))
  expect(update).toHaveBeenCalledTimes(1)
  await act(async () => { vi.advanceTimersByTime(60 * 60 * 1000) })
  expect(update).toHaveBeenCalledTimes(2)

  visibility.mockReturnValue('hidden')
  fireEvent(document, new Event('visibilitychange'))
  await act(async () => { vi.advanceTimersByTime(60 * 60 * 1000) })
  expect(update).toHaveBeenCalledTimes(2)

  visibility.mockReturnValue('visible')
  unmount()
  fireEvent(document, new Event('visibilitychange'))
  await act(async () => { vi.advanceTimersByTime(60 * 60 * 1000) })
  expect(update).toHaveBeenCalledTimes(2)
})

it('ignora a falha ao procurar versão sem conexão e tenta de novo depois', async () => {
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
  const update = vi.fn().mockRejectedValue(new Error('offline'))
  render(<PwaUpdatePrompt />)
  await act(async () => { state.options?.onRegisteredSW?.('/sw.js', { update }) })
  await act(async () => { fireEvent(document, new Event('visibilitychange')) })
  await act(async () => { fireEvent(document, new Event('visibilitychange')) })
  expect(update).toHaveBeenCalledTimes(2)
})

it('traz de volta o aviso fechado quando a versão nova ainda espera para entrar', async () => {
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
  const registration: { update: () => Promise<void>; waiting?: object } = { update: vi.fn().mockResolvedValue(undefined) }
  render(<PwaUpdatePrompt />)
  await act(async () => { state.options?.onRegisteredSW?.('/sw.js', registration) })
  await act(async () => { fireEvent(document, new Event('visibilitychange')) })
  expect(state.setNeedRefresh).not.toHaveBeenCalled()
  registration.waiting = {}
  await act(async () => { fireEvent(document, new Event('visibilitychange')) })
  expect(state.setNeedRefresh).toHaveBeenCalledExactlyOnceWith(true)
})
