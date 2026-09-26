import type { ContractStatus, InvoiceStatus, PaymentStatus, ProposalStatus } from './types.ts'

/**
 * UI copy of the backend state machines, used only to decide which buttons to show.
 * The API rejects any other change with 409, so this is never the security boundary.
 */
export const PROPOSAL_NEXT: Record<ProposalStatus, ReadonlyArray<Exclude<ProposalStatus, 'DRAFT'>>> = {
  DRAFT: ['SENT', 'CANCELLED'],
  SENT: ['VIEWED', 'EXPIRED', 'CANCELLED'],
  VIEWED: ['ACCEPTED', 'REJECTED'],
  ACCEPTED: [],
  REJECTED: [],
  EXPIRED: [],
  CANCELLED: [],
}

export const CONTRACT_NEXT: Record<ContractStatus, ReadonlyArray<Exclude<ContractStatus, 'DRAFT'>>> = {
  DRAFT: ['PENDING_SIGNATURE', 'CANCELLED'],
  PENDING_SIGNATURE: ['ACTIVE', 'CANCELLED'],
  ACTIVE: ['EXPIRED', 'TERMINATED'],
  EXPIRED: [],
  TERMINATED: [],
  CANCELLED: [],
}

/** ISSUED goes through the issue action; PARTIALLY_PAID and PAID follow recorded payments. */
export const INVOICE_NEXT: Record<InvoiceStatus, ReadonlyArray<'OVERDUE' | 'VOID' | 'CANCELLED'>> = {
  DRAFT: ['VOID', 'CANCELLED'],
  ISSUED: ['OVERDUE', 'VOID'],
  OVERDUE: ['VOID'],
  PARTIALLY_PAID: [],
  PAID: [],
  VOID: [],
  CANCELLED: [],
}

export const PAYMENT_NEXT: Record<PaymentStatus, ReadonlyArray<Exclude<PaymentStatus, 'PENDING'>>> = {
  PENDING: ['SUCCEEDED', 'FAILED', 'CANCELLED'],
  SUCCEEDED: ['REFUNDED'],
  FAILED: [],
  CANCELLED: [],
  REFUNDED: [],
}

export const PAYABLE_INVOICE_STATUSES: readonly InvoiceStatus[] = ['ISSUED', 'PARTIALLY_PAID', 'OVERDUE']

/** Changes that cannot be undone ask for confirmation first. */
export const NEGATIVE_STATUSES = new Set(['CANCELLED', 'VOID', 'TERMINATED', 'REJECTED', 'REFUNDED', 'FAILED', 'EXPIRED'])
export const IRREVERSIBLE_STATUSES = new Set([...NEGATIVE_STATUSES, 'ACCEPTED'])

/**
 * Commercial records always belong to an organization, so the CRM "unassigned intake"
 * selection means "all accessible organizations" here.
 */
export function commercialOrganizationFilter(scope: string): string | undefined {
  return scope && scope !== 'unassigned' ? scope : undefined
}

/** Converts a datetime-local value to an ISO timestamp, or undefined when empty or invalid. */
export function localDateTimeToIso(value: string): string | undefined {
  if (!value) return undefined
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString()
}

/** The staff member's calendar day as YYYY-MM-DD, which can differ from the server's UTC day. */
export function localToday(now = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}
