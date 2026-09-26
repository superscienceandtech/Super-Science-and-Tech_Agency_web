import { portalRequest, type PortalFetch } from '../api/client.ts'
import type { PageMeta } from '../types.ts'
import type {
  ClientCommercialSummary,
  ClientContract,
  ClientInvoice,
  ClientInvoiceDetail,
  ClientPayment,
  ClientProposal,
  ClientProposalDetail,
} from './types.ts'

export type ClientPage<T> = { data: T[]; meta: PageMeta }
type Item<T> = { data: T }

export const CLIENT_COMMERCIAL_PAGE_SIZE = 20

const pageQuery = (page: number) => ({ page: page > 1 ? page : undefined, limit: CLIENT_COMMERCIAL_PAGE_SIZE })

/** Read-only: the client portal has no commercial mutation endpoints. */
export function fetchClientCommercialSummary(fetchFn?: PortalFetch) {
  return portalRequest<Item<ClientCommercialSummary>>('/api/v1/client/commercial/summary', { fetchFn }).then((body) => body.data)
}

export function listClientProposals(page: number, fetchFn?: PortalFetch) {
  return portalRequest<ClientPage<ClientProposal>>('/api/v1/client/proposals', { query: pageQuery(page), fetchFn })
}

export function getClientProposal(number: string, fetchFn?: PortalFetch) {
  return portalRequest<Item<ClientProposalDetail>>(`/api/v1/client/proposals/${encodeURIComponent(number)}`, { fetchFn }).then(
    (body) => body.data,
  )
}

export function listClientContracts(page: number, fetchFn?: PortalFetch) {
  return portalRequest<ClientPage<ClientContract>>('/api/v1/client/contracts', { query: pageQuery(page), fetchFn })
}

export function getClientContract(number: string, fetchFn?: PortalFetch) {
  return portalRequest<Item<ClientContract>>(`/api/v1/client/contracts/${encodeURIComponent(number)}`, { fetchFn }).then(
    (body) => body.data,
  )
}

export function listClientInvoices(page: number, fetchFn?: PortalFetch) {
  return portalRequest<ClientPage<ClientInvoice>>('/api/v1/client/invoices', { query: pageQuery(page), fetchFn })
}

export function getClientInvoice(number: string, fetchFn?: PortalFetch) {
  return portalRequest<Item<ClientInvoiceDetail>>(`/api/v1/client/invoices/${encodeURIComponent(number)}`, { fetchFn }).then(
    (body) => body.data,
  )
}

export function listClientPayments(page: number, fetchFn?: PortalFetch) {
  return portalRequest<ClientPage<ClientPayment>>('/api/v1/client/payments', { query: pageQuery(page), fetchFn })
}

const DOCUMENT_NUMBER = /^(PROP|CON|INV|PAY)-\d{6,}$/

/** Route parameters are checked before any request; the server validates them again. */
export function isDocumentNumber(value: string, prefix: 'PROP' | 'CON' | 'INV' | 'PAY'): boolean {
  return DOCUMENT_NUMBER.test(value) && value.startsWith(`${prefix}-`)
}
