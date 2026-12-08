import { investmentApi, type InvestmentKind, type InvestmentOverview } from './investments'

export type Situation = 'investment' | 'refund' | 'partial' | 'returned' | 'canceled'
export type Entry = {
  id: string; kind: InvestmentKind; description: string; date: string; partnerId: string; partner: string; category: string
  amount: number; notes: string | null; situation: Situation; reason: string | null; version: number; purchaseId: string | null
}
export const situationLabel: Record<Situation, string> = { investment: 'Investimento', refund: 'A devolver', partial: 'Devolvido em parte', returned: 'Devolvido', canceled: 'Cancelado' }

export function entries({ investments, reimbursements }: InvestmentOverview): Entry[] {
  return [
    ...investments.map((row): Entry => ({ id: row.id, kind: 'investment', description: row.description, date: row.investedDate, partnerId: row.partnerId, partner: row.partnerName, category: row.category, amount: row.amount, notes: row.notes, situation: row.status === 'Canceled' ? 'canceled' : 'investment', reason: row.cancellationReason, version: row.version, purchaseId: null })),
    ...reimbursements.map((row): Entry => ({ id: row.id, kind: 'refund', description: row.description, date: row.expenseDate, partnerId: row.partnerId ?? '', partner: row.partnerName || 'Sócio', category: row.category, amount: row.amount, notes: null, situation: row.status === 'Canceled' ? 'canceled' : row.remainingAmount === 0 ? 'returned' : row.paidAmount > 0 ? 'partial' : 'refund', reason: null, version: row.version, purchaseId: row.purchaseId ?? null })),
  ].sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id))
}

/** Nothing already returned to the partner can be rewritten. */
export const editable = (row: Entry) => row.situation === 'investment' || row.situation === 'refund'

export type BatchAction = 'toInvestment' | 'toRefund' | 'cancel'
export const applies: Record<BatchAction, (row: Entry) => boolean> = {
  toInvestment: row => row.situation === 'refund' && !row.purchaseId,
  toRefund: row => row.situation === 'investment',
  cancel: row => editable(row) && !row.purchaseId,
}
export async function apply(action: BatchAction, row: Entry, reason: string) {
  if (action === 'toInvestment') await investmentApi.fromExpense(row.id, row.version)
  else if (action === 'toRefund') await investmentApi.toReimbursement(row.id, row.version)
  else if (row.kind === 'investment') await investmentApi.cancel(row.id, { version: row.version, reason })
  else await investmentApi.cancelReimbursement(row.id, { version: row.version, reason })
}
