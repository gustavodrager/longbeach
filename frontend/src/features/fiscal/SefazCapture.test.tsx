import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { SefazCapture, type SefazStatus } from './SefazCapture'

const response = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
const summary = { id: 'summary-1', accessKey: '3'.repeat(44), issuerTaxId: '12345678000195', issuerName: 'Fornecedor de teste', issuedAt: '2026-11-30T12:00:00Z', total: 878.9,
  situation: 'Autorizada', acknowledgementStatus: null, acknowledgedAt: null, acknowledgementError: null }
const base: SefazStatus = { enabled: true, autoAcknowledge: false, environment: 1, lastNsu: 10, maxNsu: 10, nextAllowedAt: null,
  lastSuccessAt: '2026-12-02T15:00:00Z', lastAttemptAt: '2026-12-02T15:00:00Z', lastStatus: '137', lastMessage: 'Nenhum documento localizado',
  failureCode: null, failureCount: 0, awaitingXml: [summary] }

function setup(status: SefazStatus) {
  const onImported = vi.fn(async () => {})
  const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
    const path = String(url)
    if (path.endsWith('/sync')) return response({ requests: 1, documents: 2, invoicesImported: 1, status: '138', message: 'Documentos localizados' })
    if (path.endsWith('/acknowledge')) return response({ ...summary, acknowledgementStatus: 'Registered', acknowledgedAt: '2026-12-02T16:00:00Z' })
    return response(status)
  })
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(<QueryClientProvider client={client}><SefazCapture onImported={onImported}/></QueryClientProvider>)
  return { fetch, onImported, client }
}
afterEach(() => vi.restoreAllMocks())

it('explica que a captura está desligada sem oferecer ações', async () => {
  const { client } = setup({ ...base, enabled: false, awaitingXml: [] })
  expect(await screen.findByText(/Desligada/)).toBeInTheDocument()
  expect(screen.queryByRole('button')).not.toBeInTheDocument()
  client.clear()
})

it('busca notas agora e atualiza a caixa de notas', async () => {
  const { fetch, onImported, client } = setup(base)
  fireEvent.click(await screen.findByRole('button', { name: 'Buscar notas agora' }))
  expect(await screen.findByText('2 documento(s) recebido(s), 1 nota(s) adicionada(s).')).toBeInTheDocument()
  expect(fetch.mock.calls.filter(([url, init]) => String(url).endsWith('/sefaz/sync') && init?.method === 'POST')).toHaveLength(1)
  expect(onImported).toHaveBeenCalled()
  client.clear()
})

it('respeita o intervalo da SEFAZ antes de permitir nova consulta', async () => {
  const { client } = setup({ ...base, nextAllowedAt: new Date(Date.now() + 30 * 60_000).toISOString() })
  expect(await screen.findByRole('button', { name: 'Buscar notas agora' })).toBeDisabled()
  expect(screen.getByText(/Próxima consulta permitida/)).toBeInTheDocument()
  client.clear()
})

it('pede o XML completo de um resumo com uma única ciência da operação', async () => {
  const { fetch, client } = setup(base)
  expect(await screen.findByText(/Fornecedor de teste/)).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Pedir XML completo' }))
  expect(await screen.findByText('Ciência registrada. O XML completo é buscado em seguida.')).toBeInTheDocument()
  await waitFor(() => expect(fetch.mock.calls.filter(([url]) => String(url).endsWith('/summary-1/acknowledge'))).toHaveLength(1))
  client.clear()
})

it('não oferece ciência para nota cancelada', async () => {
  const { client } = setup({ ...base, awaitingXml: [{ ...summary, situation: 'Cancelada' }] })
  expect(await screen.findByText(/Cancelada/)).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Pedir XML completo' })).not.toBeInTheDocument()
  client.clear()
})
