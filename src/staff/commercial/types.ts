import type { CurrencyTotal } from '../../lib/commercialFormat.ts'

export const ACCOUNT_STATUSES = ['ACTIVE', 'INACTIVE'] as const
export type AccountStatus = (typeof ACCOUNT_STATUSES)[number]

export const PROPOSAL_STATUSES = ['DRAFT', 'SENT', 'VIEWED', 'ACCEPTED', 'REJECTED', 'EXPIRED', 'CANCELLED'] as const
export type ProposalStatus = (typeof PROPOSAL_STATUSES)[number]

export const CONTRACT_STATUSES = ['DRAFT', 'PENDING_SIGNATURE', 'ACTIVE', 'EXPIRED', 'TERMINATED', 'CANCELLED'] as const
export type ContractStatus = (typeof CONTRACT_STATUSES)[number]

export const INVOICE_STATUSES = ['DRAFT', 'ISSUED', 'PARTIALLY_PAID', 'PAID', 'OVERDUE', 'VOID', 'CANCELLED'] as const
export type InvoiceStatus = (typeof INVOICE_STATUSES)[number]

export const PAYMENT_STATUSES = ['PENDING', 'SUCCEEDED', 'FAILED', 'CANCELLED', 'REFUNDED'] as const
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number]

export const PAYMENT_METHODS = ['BANK_TRANSFER', 'CARD', 'CASH', 'OTHER'] as const
export type PaymentMethod = (typeof PAYMENT_METHODS)[number]

export type LineItem = {
  position: number
  description: string
  quantity: string
  unitPrice: string
  discount: string
  tax: string
  lineTotal: string
}

type Totals = { subtotal: string; discount: string; tax: string; total: string }

export type CommercialAccount = {
  id: string
  createdAt: string
  updatedAt: string
  organizationId: string
  companyId: string | null
  companyName: string | null
  name: string
  billingEmail: string | null
  billingAddress: string | null
  currency: string
  status: AccountStatus
}

export type Proposal = Totals & {
  id: string
  createdAt: string
  updatedAt: string
  organizationId: string
  accountId: string
  accountName: string
  proposalNumber: string
  title: string
  status: ProposalStatus
  currency: string
  validUntil: string | null
  notes: string | null
  sentAt: string | null
  viewedAt: string | null
  acceptedAt: string | null
  rejectedAt: string | null
}

export type ProposalDetail = Proposal & { items: LineItem[] }

export type Contract = {
  id: string
  createdAt: string
  updatedAt: string
  organizationId: string
  accountId: string
  accountName: string
  proposalId: string | null
  proposalNumber: string | null
  contractNumber: string
  title: string
  status: ContractStatus
  effectiveDate: string | null
  startDate: string | null
  endDate: string | null
  signedAt: string | null
  sharedAt: string | null
  notes: string | null
}

export type Invoice = Totals & {
  id: string
  createdAt: string
  updatedAt: string
  organizationId: string
  accountId: string
  accountName: string
  contractId: string | null
  contractNumber: string | null
  proposalId: string | null
  proposalNumber: string | null
  invoiceNumber: string
  status: InvoiceStatus
  currency: string
  issueDate: string | null
  dueDate: string | null
  amountPaid: string
  amountDue: string
  issuedAt: string | null
  notes: string | null
}

export type InvoiceDetail = Invoice & { items: LineItem[] }

export type Payment = {
  id: string
  createdAt: string
  updatedAt: string
  organizationId: string
  accountId: string
  accountName: string
  invoiceId: string
  invoiceNumber: string
  paymentNumber: string
  amount: string
  currency: string
  status: PaymentStatus
  method: PaymentMethod
  provider: string | null
  providerReference: string | null
  paidAt: string | null
  refundedAt: string | null
}

export type CommercialSummary = {
  organizationId: string | null
  accounts: { total: number; active: number } | null
  proposals: { byStatus: Record<ProposalStatus, number>; openValue: CurrencyTotal[] } | null
  contracts: { byStatus: Record<ContractStatus, number> } | null
  invoices: { byStatus: Record<InvoiceStatus, number>; outstanding: CurrencyTotal[]; overdue: CurrencyTotal[] } | null
  payments: { byStatus: Record<PaymentStatus, number>; received: CurrencyTotal[] } | null
}

export type LineItemInput = { description: string; quantity: string; unitPrice: string; discount?: string; tax?: string }
