import { useRegisterSW } from 'virtual:pwa-register/react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { reloadAfterSessionRequests, reloadPage } from '../lib/sessionReload'

const updateCheckEveryMs = 60 * 60 * 1000

export function PwaUpdatePrompt() {
  const [registration, setRegistration] = useState<ServiceWorkerRegistration>()
  const reloadPending = useRef(false)
  const needsPageReload = useRef(false)
  const requestPageReload = useCallback(() => {
    if (reloadPending.current) return
    reloadPending.current = true
    void reloadAfterSessionRequests()
      .catch(() => {
        // A browser can expose Web Locks but refuse acquisition.
        try { reloadPage() } catch { /* Navigation can be blocked by the browser. */ }
      })
      .finally(() => { reloadPending.current = false })
  }, [])
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    offlineReady: [offlineReady, setOfflineReady],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW: (_url, value) => setRegistration(value),
    onNeedReload: () => {
      needsPageReload.current = true
      requestPageReload()
    },
  })

  // The browser looks for a new version when the page loads. A phone keeps the app in
  // memory for days without loading it again, so also look when the person comes back.
  useEffect(() => {
    if (!registration) return
    const check = () => {
      if (document.visibilityState !== 'visible') return
      // A version already downloaded raises no new event: bring a closed notice back.
      if (registration.waiting) setNeedRefresh(true)
      // Offline or server unavailable: the next check tries again.
      void registration.update().catch(() => {})
    }
    document.addEventListener('visibilitychange', check)
    const timer = window.setInterval(check, updateCheckEveryMs)
    return () => {
      document.removeEventListener('visibilitychange', check)
      window.clearInterval(timer)
    }
  }, [registration, setNeedRefresh])

  if (!needRefresh && !offlineReady) return null

  return (
    <aside className="pwa-notice" role="status" aria-live="polite">
      <div>
        <strong>{needRefresh ? 'Atualização disponível' : 'Aplicativo pronto'}</strong>
        <span>{needRefresh ? 'Atualize quando terminar o que está fazendo.' : 'O sistema pode ser aberto novamente mesmo sem conexão.'}</span>
      </div>
      {needRefresh && (
        <button type="button" onClick={() => {
          if (needsPageReload.current) requestPageReload()
          else void updateServiceWorker(true)
        }}>
          Atualizar agora
        </button>
      )}
      <button
        className="pwa-dismiss"
        type="button"
        aria-label="Fechar aviso"
        onClick={() => {
          setNeedRefresh(false)
          setOfflineReady(false)
        }}
      >
        ×
      </button>
    </aside>
  )
}
