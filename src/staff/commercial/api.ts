import { staffRequest } from '../api/client.ts'
import type { ListQuery } from '../lib/paging.ts'
import type { Paged } from '../types.ts'
import type {
  AccountStatus,
  CommercialAccount,
  CommercialSummary,
  Contract,
  ContractStatus,
  Invoice,
  InvoiceDetail,
  LineItemInput,
  Payment,
  PaymentMethod,
  PaymentStatus,
  Proposal,
  ProposalDetail,
  ProposalStatus,
} from './types.ts'

type Item<T> = { data: T }
const BASE = '/api/v1/commercial'
const unwrap = <T>(result: Item<T>) => result.data

export function fetchCommercialSummary(query: ListQuery) {
  return staffRequest<Item<CommercialSummary>>(`${BASE}/summary`, { query }).then(unwrap)
}

export function fetchAccounts(query: ListQuery) {
  return staffRequest<Paged<CommercialAccount>>(`${BASE}/accounts`, { query })
}

export function fetchAccount(id: string) {
  return staffRequest<Item<CommercialAccount>>(`${BASE}/accounts/${id}`).then(unwrap)
}

export function createAccount(body: {
  name: string
  currency: string
  organizationId?: string
  companyId?: string
  billingEmail?: string
  billingAddress?: string
}) {
  return staffRequest<Item<CommercialAccount>>(`${BASE}/accounts`, { method: 'POST', body }).then(unwrap)
}

export function updateAccount(
  id: string,
  body: Partial<{ name: string; billingEmail: string | null; billingAddress: string | null; currency: string; status: AccountStatus }>,
) {
  return staffRequest<Item<CommercialAccount>>(`${BASE}/accounts/${id}`, { method: 'PATCH', body }).then(unwrap)
}

export function fetchProposals(query: ListQuery) {
  return staffRequest<Paged<Proposal>>(`${BASE}/proposals`, { query })
}

export function fetchProposal(id: string) {
  return staffRequest<Item<ProposalDetail>>(`${BASE}/proposals/${id}`).then(unwrap)
}

export function createProposal(body: { accountId: string; title: string; validUntil?: string; notes?: string; items: LineItemInput[] }) {
  return staffRequest<Item<ProposalDetail>>(`${BASE}/proposals`, { method: 'POST', body }).then(unwrap)
}

export function updateProposal(
  id: string,
  body: Partial<{ title: string; validUntil: string | null; notes: string | null; items: LineItemInput[] }>,
) {
  return staffRequest<Item<ProposalDetail>>(`${BASE}/proposals/${id}`, { method: 'PATCH', body }).then(unwrap)
}

export function setProposalStatus(id: string, status: Exclude<ProposalStatus, 'DRAFT'>) {
  return staffRequest<Item<ProposalDetail>>(`${BASE}/proposals/${id}/status`, { method: 'POST', body: { status } }).then(unwrap)
}

export function fetchContracts(query: ListQuery) {
  return staffRequest<Paged<Contract>>(`${BASE}/contracts`, { query })
}

export function fetchContract(id: string) {
  return staffRequest<Item<Contract>>(`${BASE}/contracts/${id}`).then(unwrap)
}

export function createContract(body: {
  accountId: string
  proposalId?: string
  title: string
  effectiveDate?: string
  startDate?: string
  endDate?: string
  notes?: string
}) {
  return staffRequest<Item<Contract>>(`${BASE}/contracts`, { method: 'POST', body }).then(unwrap)
}

export function updateContract(
  id: string,
  body: Partial<{ title: string; effectiveDate: string | null; startDate: string | null; endDate: string | null; notes: string | null }>,
) {
  return staffRequest<Item<Contract>>(`${BASE}/contracts/${id}`, { method: 'PATCH', body }).then(unwrap)
}

export function setContractStatus(id: string, body: { status: Exclude<ContractStatus, 'DRAFT'>; signedAt?: string }) {
  return staffRequest<Item<Contract>>(`${BASE}/contracts/${id}/status`, { method: 'POST', body }).then(unwrap)
}

export function fetchInvoices(query: ListQuery) {
  return staffRequest<Paged<Invoice>>(`${BASE}/invoices`, { query })
}

export function fetchInvoice(id: string) {
  return staffRequest<Item<InvoiceDetail>>(`${BASE}/invoices/${id}`).then(unwrap)
}

export function createInvoice(body: {
  accountId: string
  contractId?: string
  proposalId?: string
  issueDate?: string
  dueDate?: string
  notes?: string
  items?: LineItemInput[]
}) {
  return staffRequest<Item<InvoiceDetail>>(`${BASE}/invoices`, { method: 'POST', body }).then(unwrap)
}

export function updateInvoice(
  id: string,
  body: Partial<{ issueDate: string | null; dueDate: string | null; notes: string | null; items: LineItemInput[] }>,
) {
  return staffRequest<Item<InvoiceDetail>>(`${BASE}/invoices/${id}`, { method: 'PATCH', body }).then(unwrap)
}

export function issueInvoice(id: string, body: { issueDate?: string }) {
  return staffRequest<Item<InvoiceDetail>>(`${BASE}/invoices/${id}/issue`, { method: 'POST', body }).then(unwrap)
}

export function setInvoiceStatus(id: string, status: 'OVERDUE' | 'VOID' | 'CANCELLED') {
  return staffRequest<Item<InvoiceDetail>>(`${BASE}/invoices/${id}/status`, { method: 'POST', body: { status } }).then(unwrap)
}

export function fetchPayments(query: ListQuery) {
  return staffRequest<Paged<Payment>>(`${BASE}/payments`, { query })
}

export function fetchPayment(id: string) {
  return staffRequest<Item<Payment>>(`${BASE}/payments/${id}`).then(unwrap)
}

export function createPayment(body: {
  invoiceId: string
  amount: string
  method: PaymentMethod
  status: 'PENDING' | 'SUCCEEDED'
  paidAt?: string
  provider?: string
  providerReference?: string
}) {
  return staffRequest<Item<Payment>>(`${BASE}/payments`, { method: 'POST', body }).then(unwrap)
}

export function setPaymentStatus(id: string, body: { status: Exclude<PaymentStatus, 'PENDING'>; paidAt?: string }) {
  return staffRequest<Item<Payment>>(`${BASE}/payments/${id}/status`, { method: 'POST', body }).then(unwrap)
}
