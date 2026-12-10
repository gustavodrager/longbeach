import { apiFetch } from '../../lib/http'

/**
 * Visão enxuta do que está em aberto para o balcão (ADR-029, D2). Não traz observações, anexos nem lançamentos a pagar.
 * `version` é a que o recebimento precisa devolver.
 */
export type OpenReceivable = {
  id: string; version: number; description: string; origin: string; customerName: string; customerRegistered: boolean
  amount: number; dueDate: string; daysLate: number
}
export type OpenReceivablesPage = { items: OpenReceivable[]; total: number; page: number; pageSize: number }

export const deskPageSize = 20

export const openReceivablesApi = {
  list: (search: string, page: number, signal?: AbortSignal) => {
    const params = new URLSearchParams({ page: String(page), pageSize: String(deskPageSize) })
    if (search.trim()) params.set('search', search.trim())
    return apiFetch<OpenReceivablesPage>(`/api/v1/receivables/open?${params}`, { signal })
  },
}
