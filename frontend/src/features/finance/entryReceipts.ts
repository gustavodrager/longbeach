import { apiFetch } from '../../lib/http'

export const receiptMethods = ['Dinheiro', 'Pix', 'Cartão de débito', 'Cartão de crédito', 'Transferência', 'Outro'] as const

export type EntryReceiptItem = {
  id: string; type: 'Receipt' | 'Reversal'; reversesId: string | null; amount: number; receivedDate: string; method: string
  notes: string | null; reason: string | null; actorId: string; recordedAtUtc: string; reversed: boolean
}
export type EntryReceiptHistory = { entryId: string; version: number; status: string; amount: number; paidDate: string; items: EntryReceiptItem[] }
export type NewEntryReceipt = { operationId: string; amount: number; receivedDate: string; version: number; method: string; notes: string | null }
export type NewEntryReversal = { operationId: string; version: number; reason: string }

const base = (entryId: string) => `/api/v1/receivables/${encodeURIComponent(entryId)}/receipts`

export const receiptApi = {
  history: (entryId: string, signal?: AbortSignal) => apiFetch<EntryReceiptHistory>(base(entryId), { signal }),
  receive: (entryId: string, value: NewEntryReceipt) => apiFetch<EntryReceiptHistory>(base(entryId), { method: 'POST', body: JSON.stringify(value) }),
  reverse: (entryId: string, receiptId: string, value: NewEntryReversal) =>
    apiFetch<EntryReceiptHistory>(`${base(entryId)}/${encodeURIComponent(receiptId)}/reversal`, { method: 'POST', body: JSON.stringify(value) }),
}

/** O recebimento ativo é o último que ainda não foi estornado. */
export function activeReceipt(history: EntryReceiptHistory) {
  return [...history.items].reverse().find(item => item.type === 'Receipt' && !item.reversed)
}
