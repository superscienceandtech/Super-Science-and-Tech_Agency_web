import type {
  ContractStatus,
  InvoiceStatus,
  LineItem,
  PaymentMethod,
  PaymentStatus,
  ProposalStatus,
} from './types.ts'

/**
 * Client-facing shapes. Deliberately separate from staff DTOs: no database ids, organization or
 * account ids, internal notes, staff actors, provider names, or provider references.
 * Documents are addressed by their public number.
 */
export type ClientLineItem = LineItem

export type ClientAccountView = {
  name: string
  currency: string
  billingEmail: string | null
  billingAddress: string | null
}

export type ClientProposalView = {
  number: string
  title: string
  status: ProposalStatus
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

export type ClientContractView = {
  number: string
  title: string
  status: ContractStatus
  accountName: string
  proposalNumber: string | null
  effectiveDate: string | null
  startDate: string | null
  endDate: string | null
  signedAt: string | null
  sharedAt: string | null
}

export type ClientInvoiceView = {
  number: string
  status: InvoiceStatus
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

export type ClientPaymentView = {
  number: string
  invoiceNumber: string
  amount: string
  currency: string
  status: PaymentStatus
  method: PaymentMethod
  paidAt: string | null
  refundedAt: string | null
  createdAt: string
}
