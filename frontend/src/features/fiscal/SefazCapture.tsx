import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { apiFetch } from '../../lib/http'
import { formatDocument } from '../../lib/inputFormatting'

const root = '/api/v1/received-invoices/sefaz'
const money = (value: number) => value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const when = (value: string) => new Date(value).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' })

export type SefazSummary = {
  id: string; accessKey: string; issuerTaxId: string; issuerName: string; issuedAt: string | null; total: number | null
  situation: string; acknowledgementStatus: string | null; acknowledgedAt: string | null; acknowledgementError: string | null
}
export type SefazStatus = {
  enabled: boolean; autoAcknowledge: boolean; environment: number; lastNsu: number; maxNsu: number
  nextAllowedAt: string | null; lastSuccessAt: string | null; lastAttemptAt: string | null
  lastStatus: string | null; lastMessage: string | null; failureCode: string | null; failureCount: number
  awaitingXml: SefazSummary[]
}
type RunResult = { requests: number; documents: number; invoicesImported: number; status: string; message: string }

/** Captura automática das NF-e emitidas para a Arena (Distribuição DF-e da SEFAZ). */
export function SefazCapture({ onImported }: { onImported: () => Promise<void> }) {
  const client = useQueryClient()
  const status = useQuery({ queryKey: ['sefaz-dfe'], queryFn: () => apiFetch<SefazStatus>(root), retry: false })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  async function act(action: () => Promise<string>) {
    if (busy) return
    setBusy(true); setError(''); setMessage('')
    try { setMessage(await action()); await client.invalidateQueries({ queryKey: ['sefaz-dfe'] }); await onImported() }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Não foi possível consultar a SEFAZ.') }
    finally { setBusy(false) }
  }
  if (status.isPending || status.isError || !status.data) return null
  const data = status.data
  if (!data.enabled) return <section className="operation-card sefaz-capture" aria-label="Captura automática pela SEFAZ">
    <h2>Captura automática pela SEFAZ</h2>
    <p>Desligada. Quando o certificado digital A1 da Arena for cadastrado no servidor, as notas emitidas para o CNPJ chegam aqui sozinhas.</p>
  </section>
  const waiting = data.nextAllowedAt !== null && new Date(data.nextAllowedAt).getTime() > Date.now()
  return <section className="operation-card sefaz-capture" aria-label="Captura automática pela SEFAZ">
    <h2>Captura automática pela SEFAZ</h2>
    <p>{data.lastSuccessAt ? `Última consulta: ${when(data.lastSuccessAt)}.` : 'Nenhuma consulta concluída ainda.'}
      {data.nextAllowedAt && waiting ? ` Próxima consulta permitida: ${when(data.nextAllowedAt)}.` : ''}
      {data.environment === 2 ? ' Ambiente de homologação.' : ''}</p>
    {data.failureCode && <p role="alert">A última tentativa falhou ({data.failureCode}). O sistema tenta novamente sozinho.</p>}
    <button disabled={busy || waiting} onClick={() => void act(async () => {
      const result = await apiFetch<RunResult>(root + '/sync', { method: 'POST' })
      return result.documents === 0 ? 'Nenhum documento novo na SEFAZ.' : `${result.documents} documento(s) recebido(s), ${result.invoicesImported} nota(s) adicionada(s).`
    })}>{busy ? 'Consultando…' : 'Buscar notas agora'}</button>
    {error && <p role="alert" className="bar-error">{error}</p>}{message && <p role="status">{message}</p>}
    <h3>Notas aguardando o XML completo</h3>
    {data.awaitingXml.length === 0 ? <p>Nenhuma.</p> : <>
      <p>A SEFAZ envia primeiro um resumo. O XML completo, com os itens, fica disponível depois da Ciência da Operação{data.autoAcknowledge ? ', enviada automaticamente' : ''}.</p>
      <ul className="invoice-list">{data.awaitingXml.map(item => <li key={item.id}>
        <span>{item.issuerName || formatDocument(item.issuerTaxId)} · {item.total !== null ? money(item.total) : 'valor não informado'}
          {item.issuedAt ? ` · ${new Date(item.issuedAt).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })}` : ''} · {item.situation}
          {item.acknowledgementStatus === 'Registered' ? ' · Ciência registrada, aguardando XML' : ''}
          {item.acknowledgementStatus === 'Failed' ? ` · Ciência recusada: ${item.acknowledgementError ?? ''}` : ''}</span>
        {item.situation === 'Autorizada' && item.acknowledgementStatus !== 'Registered' && <button disabled={busy} onClick={() => void act(async () => {
          const result = await apiFetch<SefazSummary>(`${root}/${item.id}/acknowledge`, { method: 'POST' })
          return result.acknowledgementStatus === 'Registered' ? 'Ciência registrada. O XML completo é buscado em seguida.' : 'A SEFAZ não registrou a ciência. Confira o motivo na lista.'
        })}>Pedir XML completo</button>}
      </li>)}</ul>
    </>}
  </section>
}
