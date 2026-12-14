import type { BusinessAllocation } from '../finance/businessUnits'
import type { FinancialReceipt } from '../finance/receiptSources'
export type Court = { id: string; version?: number; costsVisible?: boolean; name: string; sport: string; status: 'Disponível' | 'Manutenção'; openingTime: string; closingTime: string; operatingDays?: number[]; scheduleConfirmed?: boolean; hourlyRentalAmount?: number | null; weekendPackageAmount?: number | null; weekendPackageHours?: number | null; weekendPackageLatestEndTime?: string | null }
export type Reservation = {
  customerId?: string | null
  id: string; version?: number; costsVisible?: boolean; name: string; courtId: string; date: string; startTime: string; endTime: string
  customerName: string; phone: string; amount: number; status: 'Confirmada' | 'Chegou' | 'Concluída' | 'Cancelada' | 'Bloqueio'; notes: string
  activityKind?: 'Trial' | 'SingleLesson'; teacherId?: string;
  rentalGroupId?: string; rentalMonth?: string; groupId?: string; groupTitle?: string; occurrenceIndex?: number
  classId?: string; cancelledByClassDeletion?: boolean
}
export type RecurringReservationInput = {
  customerId?: string | null
  operationId: string; groupTitle: string; courtId: string; startDate: string; startTime: string; endTime: string; weeks: number
  customerName: string; phone: string; amount: number; notes: string
}
export type RecurringReservationResponse = { groupId: string; groupTitle: string; reservations: Reservation[] }
export type ArenaClass = {
  id: string; version?: number; costsVisible?: boolean; name: string; sport: string; courtId: string; weekDay: number; startTime: string; endTime: string
  startDate?: string; teacherId: string; secondTeacherId?: string; studentLimit?: number | null; capacity: number; studentIds: string[]; status: 'Ativa' | 'Pausada' | 'Encerrada'; notes: string
  deletedAt?: string; deletedBy?: string; deletedEffectiveDate?: string; deletedPreviousStatus?: 'Ativa' | 'Pausada' | 'Encerrada'
}
export type Enrollment = { id: string; version?: number; costsVisible?: boolean; name: string; studentId: string; classId: string; startDate: string; endDate?: string; status: 'Ativa' | 'Encerrada'; monthlyAmount: number | null; closedByClassDeletion?: boolean; cancelledBeforeStart?: boolean }
export type ClassDeletionResponse = { class: ArenaClass; enrollments: Enrollment[]; reservations: Reservation[] }
export type Presence = { id: string; version?: number; costsVisible?: boolean; name: string; classId: string; studentId: string; date: string; status: 'Presente' | 'Ausente' }
export type FinanceEntry = BusinessAllocation & FinancialReceipt & {
  id: string; version?: number; costsVisible?: boolean; name: string; direction: 'Receber' | 'Pagar'; origin: 'Bar' | 'Escola' | 'Locações' | 'Arena'
  amount: number; dueDate: string; status: 'Pendente' | 'Pago' | 'Cancelado'; paidDate: string; notes: string
  sourceId?: string; sourceKind?: 'rentalMonths' | 'enrollments' | 'reservations' | 'projects' | 'maintenance'; month?: string
  /** Recebimento ativo no diário. É gravado só pelo servidor; some quando há estorno. */
  receipt?: { id: string; method: string; receivedDate: string } | null
}
export type Maintenance = {
  id: string; version?: number; costsVisible?: boolean; name: string; area: string; owner: string; dueDate: string
  status: 'Aberta' | 'Em andamento' | 'Concluída' | 'Cancelada'; priority: 'Normal' | 'Urgente'; notes: string
}

export type CourtScheduleBlock = { source: 'Aula' | 'Aula experimental' | 'Aula avulsa' | 'Reserva' | 'Bloqueio'; startTime: string; endTime: string; sourceId: string | null }
export type CourtScheduleRow = { courtId: string; openingTime: string; closingTime: string; availableMinutes: number | null; operatingMinutes?: number; closedForDay?: boolean; schedulePending?: boolean; reservedMinutes: number; classMinutes: number; closedForMaintenance: boolean; hasConflict: boolean; blocks: CourtScheduleBlock[]; occupiedMinutes?: number; freeIntervals?: { startTime: string; endTime: string }[] | null }
export type CourtSchedule = { date: string; updatedAtUtc: string; courts: CourtScheduleRow[] }

export type CourtScheduleRange = { from: string; to: string; updatedAtUtc: string; days: CourtSchedule[] }
