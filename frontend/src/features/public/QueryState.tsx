import type { ReactNode } from 'react'

type Props = { pending: boolean; error: boolean; onRetry: () => void; what: string; children: ReactNode }

/** Carregando e falha ficam no lugar do conteúdo: o resto do site continua útil. */
export function QueryState({ pending, error, onRetry, what, children }: Props) {
  if (pending) return <p className="pub-status" role="status">Carregando {what}…</p>
  if (error) return <div className="pub-status" role="alert">
    <p>Não foi possível carregar {what} agora.</p>
    <button type="button" className="pub-retry" onClick={onRetry}>Tentar de novo</button>
  </div>
  return <>{children}</>
}
