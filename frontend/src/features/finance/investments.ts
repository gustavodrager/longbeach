import { apiFetch } from '../../lib/http'
import { expenseApi, parseExpenseMoney, type ExpenseDetail, type ExpensePartner, type ExpenseRow } from './expenses'

export const investmentCategories = ['Material', 'Obra e equipamentos', 'Bar e cozinha', 'Banheiro e vestiário', 'Limpeza e higiene', 'Alimentação', 'Suplementos', 'Aporte em dinheiro', 'Outros'] as const
export type Investment = {
  id: string; description: string; amount: number; investedDate: string; partnerId: string; partnerName: string; category: string
  notes: string | null; status: 'Active' | 'Canceled'; cancellationReason: string | null; sourceExpenseId: string | null; version: number
}
export type InvestmentOverview = { investments: Investment[]; reimbursements: ExpenseRow[]; partners: ExpensePartner[] }
export type NewInvestment = { description: string; amount: number; investedDate: string; partnerId: string; category: string; notes?: string }
export type RecordUpdate = { version: number; description: string; amount: number; date: string; partnerId: string; category: string; notes: string | null }
export type RecordHistory = { at: string; actor: string; action: string; changes: { field: string; before: string | null; after: string | null }[] }

const base = '/api/v1/partner-investments'
export const investmentApi = {
  overview: (signal?: AbortSignal) => apiFetch<InvestmentOverview>(base, { signal }),
  create: (id: string, value: NewInvestment) => apiFetch<Investment>(`${base}/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify(value) }),
  cancel: (id: string, value: { version: number; reason: string }) => apiFetch<Investment>(`${base}/${encodeURIComponent(id)}/cancel`, { method: 'POST', body: JSON.stringify(value) }),
  fromExpense: (id: string, version: number) => apiFetch<Investment>(`${base}/from-expense/${encodeURIComponent(id)}`, { method: 'POST', body: JSON.stringify({ version }) }),
  update: (id: string, value: RecordUpdate) => apiFetch<Investment>(`${base}/${encodeURIComponent(id)}/update`, { method: 'POST', body: JSON.stringify(value) }),
  toReimbursement: (id: string, version: number) => apiFetch<ExpenseDetail>(`${base}/${encodeURIComponent(id)}/to-reimbursement`, { method: 'POST', body: JSON.stringify({ version }) }),
  updateReimbursement: (id: string, value: RecordUpdate) => apiFetch<ExpenseDetail>(`${base}/reimbursements/${encodeURIComponent(id)}/update`, { method: 'POST', body: JSON.stringify(value) }),
  cancelReimbursement: (id: string, value: { version: number; reason: string }) => apiFetch<ExpenseDetail>(`${base}/reimbursements/${encodeURIComponent(id)}/cancel`, { method: 'POST', body: JSON.stringify(value) }),
  history: (id: string, signal?: AbortSignal) => apiFetch<RecordHistory[]>(`${base}/${encodeURIComponent(id)}/history`, { signal }),
}

export type InvestmentKind = 'investment' | 'refund'
export type InvestmentFormValues = { description: string; category: string; amount: number; date: string; partnerId: string; notes?: string }
// Investimento soma na parte do sócio e não gera dívida. "A devolver" é uma despesa paga pelo sócio, que a arena reembolsa.
export async function saveRecord(id: string, kind: InvestmentKind, { description, category, amount, date, partnerId, notes }: InvestmentFormValues) {
  if (kind === 'investment') await investmentApi.create(id, { description, category, amount, investedDate: date, partnerId, notes })
  else await expenseApi.create(id, { description, kind: 'Expense', category, beneficiary: '', amount, paidBy: 'Partner', partnerId, dueDate: null, expenseDate: date, origin: 'Arena', allocationScope: 'Unclassified', businessUnitId: null, notes })
}

export type PartnerTotals = { name: string; invested: number; returned: number; pending: number }
/** Investment is the partner's share; reimbursements are only what the arena owes or already returned. */
export function partnerTotals({ investments, reimbursements }: Pick<InvestmentOverview, 'investments' | 'reimbursements'>): PartnerTotals[] {
  const totals = new Map<string, PartnerTotals>()
  const of = (id: string | null, name: string | null) => {
    const key = id ?? name ?? ''; const current = totals.get(key) ?? { name: name || 'Sócio', invested: 0, returned: 0, pending: 0 }
    totals.set(key, current); return current
  }
  for (const row of investments) if (row.status === 'Active') of(row.partnerId, row.partnerName).invested += row.amount
  for (const row of reimbursements) if (row.status !== 'Canceled') { const total = of(row.partnerId, row.partnerName); total.returned += row.paidAmount; total.pending += row.remainingAmount }
  return [...totals.values()].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
}

export type ImportRow = { id: string; date: string; kind: InvestmentKind; description: string; amount: number; category: string; notes: string }
const header = ['id', 'data', 'tipo', 'descricao', 'valor', 'categoria', 'observacao']
function cells(text: string) {
  const rows: string[][] = [[]]; let value = ''; let quoted = false
  for (let i = 0; i < text.length; i++) {
    const char = text[i]
    if (quoted) { if (char !== '"') value += char; else if (text[i + 1] === '"') { value += '"'; i++ } else quoted = false }
    else if (char === '"') quoted = true
    else if (char === ';') { rows.at(-1)!.push(value); value = '' }
    else if (char === '\n') { rows.at(-1)!.push(value); value = ''; rows.push([]) }
    else if (char !== '\r') value += char
  }
  rows.at(-1)!.push(value)
  return rows.filter(row => row.some(cell => cell.trim()))
}
/** The file brings the record keys, so sending it twice never duplicates a record. */
export function parseImport(text: string, today: string): ImportRow[] {
  const [first, ...rows] = cells(text.replace(/^﻿/, ''))
  if (!first || first.map(cell => cell.trim().toLowerCase()).join(';') !== header.join(';')) throw new Error(`O arquivo precisa ter as colunas ${header.join(', ')}.`)
  if (!rows.length) throw new Error('O arquivo não tem lançamentos.')
  const seen = new Set<string>()
  return rows.map((row, index) => {
    const [id, date, type, description, money, category, notes = ''] = row.map(cell => cell.trim()); const line = index + 2
    const amount = parseExpenseMoney(money ?? '')
    if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id) || seen.has(id.toLowerCase())) throw new Error(`Linha ${line}: confira o id.`)
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date ?? '') || Number.isNaN(Date.parse(date)) || date > today) throw new Error(`Linha ${line}: confira a data.`)
    if (type !== 'Investimento' && type !== 'A devolver') throw new Error(`Linha ${line}: o tipo deve ser Investimento ou A devolver.`)
    if (!description || description.length > 240) throw new Error(`Linha ${line}: confira a descrição.`)
    if (amount === null) throw new Error(`Linha ${line}: confira o valor.`)
    seen.add(id.toLowerCase())
    return { id, date, kind: type === 'Investimento' ? 'investment' : 'refund', description, amount, category: category || 'Outros', notes }
  })
}
