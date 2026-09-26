import type { CurrencyTotal } from '../../lib/commercialFormat.ts'

/**
 * Client-facing commercial views. Documents are identified by their number; the API never
 * returns internal ids, notes, organization ids or payment provider details to clients.
 */
export type ClientLineItem = {
  position: number
  description: string
  quantity: string
  unitPrice: string
  discount: string
  tax: string
  lineTotal: string
}

export type ClientAccountView = {
  name: string
  currency: string
  billingEmail: string | null
  billingAddress: string | null
}

export type ClientProposal = {
  number: string
  title: string
  status: 'SENT' | 'VIEWED' | 'ACCEPTED' | 'REJECTED' | 'EXPIRED' | 'CANCELLED'
  accountName: string
  currency: string
  subtotal: string
  discount: string
  tax: string
  total: string
  validUntil: string | null
  sentAt: string | null
  acceptedAt: string | null
  rejectedAt: string | null
}

export type ClientProposalDetail = ClientProposal & { items: ClientLineItem[] }

export type ClientContract = {
  number: string
  title: string
  status: 'PENDING_SIGNATURE' | 'ACTIVE' | 'EXPIRED' | 'TERMINATED' | 'CANCELLED'
  accountName: string
  proposalNumber: string | null
  effectiveDate: string | null
  startDate: string | null
  endDate: string | null
  signedAt: string | null
  sharedAt: string | null
}

export type ClientInvoice = {
  number: string
  status: 'ISSUED' | 'PARTIALLY_PAID' | 'PAID' | 'OVERDUE' | 'VOID' | 'CANCELLED'
  accountName: string
  contractNumber: string | null
  proposalNumber: string | null
  currency: string
  issueDate: string | null
  dueDate: string | null
  subtotal: string
  discount: string
  tax: string
  total: string
  amountPaid: string
  amountDue: string
}

export type ClientInvoiceDetail = ClientInvoice & { items: ClientLineItem[] }

export type ClientPayment = {
  number: string
  invoiceNumber: string
  amount: string
  currency: string
  status: 'PENDING' | 'SUCCEEDED' | 'FAILED' | 'CANCELLED' | 'REFUNDED'
  method: 'CARD' | 'BANK_TRANSFER' | 'CASH' | 'OTHER'
  paidAt: string | null
  refundedAt: string | null
  createdAt: string
}

export type ClientCommercialSummary = {
  accounts: ClientAccountView[]
  proposals: { byStatus: Record<string, number> } | null
  contracts: { byStatus: Record<string, number> } | null
  invoices: { byStatus: Record<string, number>; outstanding: CurrencyTotal[] } | null
  payments: { received: CurrencyTotal[] } | null
}
