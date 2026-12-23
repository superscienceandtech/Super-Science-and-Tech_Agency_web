import { conflictError } from '../validation/errors.ts'
import type { ContractStatus, InvoiceStatus, PaymentStatus, ProposalStatus } from './types.ts'

/** The only status changes the API accepts. Anything else is a 409. */
export const PROPOSAL_TRANSITIONS: Record<ProposalStatus, readonly ProposalStatus[]> = {
  DRAFT: ['SENT', 'CANCELLED'],
  SENT: ['VIEWED', 'EXPIRED', 'CANCELLED'],
  VIEWED: ['ACCEPTED', 'REJECTED'],
  ACCEPTED: [],
  REJECTED: [],
  EXPIRED: [],
  CANCELLED: [],
}

export const CONTRACT_TRANSITIONS: Record<ContractStatus, readonly ContractStatus[]> = {
  DRAFT: ['PENDING_SIGNATURE', 'CANCELLED'],
  PENDING_SIGNATURE: ['ACTIVE', 'CANCELLED'],
  ACTIVE: ['EXPIRED', 'TERMINATED'],
  EXPIRED: [],
  TERMINATED: [],
  CANCELLED: [],
}

/**
 * Staff-requested invoice changes. ISSUED is only reachable through the issue endpoint, and
 * PARTIALLY_PAID / PAID are derived from succeeded payments, never requested.
 */
export const INVOICE_TRANSITIONS: Record<InvoiceStatus, readonly InvoiceStatus[]> = {
  DRAFT: ['ISSUED', 'VOID', 'CANCELLED'],
  ISSUED: ['OVERDUE', 'VOID'],
  OVERDUE: ['VOID'],
  PARTIALLY_PAID: [],
  PAID: [],
  VOID: [],
  CANCELLED: [],
}

export const INVOICE_REQUESTABLE_STATUSES = ['OVERDUE', 'VOID', 'CANCELLED'] as const
export type InvoiceRequestableStatus = (typeof INVOICE_REQUESTABLE_STATUSES)[number]

/** Invoices that can receive payments and whose status follows the balance. */
export const PAYABLE_INVOICE_STATUSES: readonly InvoiceStatus[] = ['ISSUED', 'PARTIALLY_PAID', 'OVERDUE']
const BALANCE_TRACKED_STATUSES: readonly InvoiceStatus[] = ['ISSUED', 'PARTIALLY_PAID', 'PAID', 'OVERDUE']

export const PAYMENT_TRANSITIONS: Record<PaymentStatus, readonly PaymentStatus[]> = {
  PENDING: ['SUCCEEDED', 'FAILED', 'CANCELLED'],
  SUCCEEDED: ['REFUNDED'],
  FAILED: [],
  CANCELLED: [],
  REFUNDED: [],
}

export const PAYMENT_CREATE_STATUSES = ['PENDING', 'SUCCEEDED'] as const

function assertTransition<S extends string>(table: Record<S, readonly S[]>, from: S, to: S, noun: string) {
  if (!table[from].includes(to)) {
    throw conflictError(`A ${noun} cannot move from ${from} to ${to}.`)
  }
}

export function assertProposalTransition(from: ProposalStatus, to: ProposalStatus) {
  assertTransition(PROPOSAL_TRANSITIONS, from, to, 'proposal')
}

export function assertContractTransition(from: ContractStatus, to: ContractStatus) {
  assertTransition(CONTRACT_TRANSITIONS, from, to, 'contract')
}

export function assertInvoiceTransition(from: InvoiceStatus, to: InvoiceStatus) {
  assertTransition(INVOICE_TRANSITIONS, from, to, 'invoice')
}

export function assertPaymentTransition(from: PaymentStatus, to: PaymentStatus) {
  assertTransition(PAYMENT_TRANSITIONS, from, to, 'payment')
}

/**
 * Status implied by the balance after payments change. Refunds can move a PAID invoice back.
 * An unpaid invoice keeps OVERDUE if it was overdue; otherwise it returns to ISSUED.
 */
export function balanceStatus(
  current: InvoiceStatus,
  balance: { paidMinor: bigint; dueMinor: bigint },
  wasOverdue: boolean,
): InvoiceStatus {
  if (!BALANCE_TRACKED_STATUSES.includes(current)) return current
  if (balance.dueMinor === 0n) return 'PAID'
  if (balance.paidMinor > 0n) return 'PARTIALLY_PAID'
  return wasOverdue ? 'OVERDUE' : 'ISSUED'
}
