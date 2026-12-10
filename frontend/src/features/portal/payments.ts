export type PortalCharge = { id: string; description: string; source: string; competence: string | null; dueDate: string; amount: number; status: 'Pendente' | 'Pago' | 'Cancelado'; paidDate: string; overdue: boolean }
export type PortalTabItem = { id: string; name: string; quantity: number; unitPrice: number; total: number; state: string }
export type PortalBarTab = { id: string; title: string; total: number; paid: number; pending: number; due: number; discount: number; items: PortalTabItem[] }

/** Orientação de pagamento aprovada pelo proprietário (ADR-029, decisão D5). Não há pagamento online. */
export const paymentGuidance = 'Para pagar, procure a recepção da Long Beach ou combine o pagamento com a equipe. Aceitamos dinheiro, Pix e cartão.'

export const sumCents = (values: number[]) => values.reduce((total, value) => total + Math.round(value * 100), 0) / 100
export const civilDate = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) ? value.split('-').reverse().join('/') : 'data a confirmar'
export const competenceLabel = (month: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(month)
  ? new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${month}-01T12:00:00Z`))
  : month
