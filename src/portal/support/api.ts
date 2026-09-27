import { portalRequest, type PortalFetch } from '../api/client.ts'
import type { TicketStatus } from '../../lib/supportFormat.ts'
import type { PageMeta } from '../types.ts'
import type { ClientTicket, ClientTicketMessage, NewClientTicket } from './types.ts'

export type ClientPage<T> = { data: T[]; meta: PageMeta }
type Item<T> = { data: T }

export const SUPPORT_PAGE_SIZE = 20
export const SUPPORT_MESSAGE_PAGE_SIZE = 50

const TICKET_NUMBER = /^SUP-\d{6,}$/

/** Route parameters are checked before any request; the server validates them again. */
export function isTicketNumber(value: string): boolean {
  return TICKET_NUMBER.test(value)
}

const ticketPath = (number: string) => `/api/v1/client/support/tickets/${encodeURIComponent(number)}`

export function listClientTickets(page: number, status: TicketStatus | undefined, fetchFn?: PortalFetch) {
  return portalRequest<ClientPage<ClientTicket>>('/api/v1/client/support/tickets', {
    query: { page: page > 1 ? page : undefined, limit: SUPPORT_PAGE_SIZE, status },
    fetchFn,
  })
}

export function getClientTicket(number: string, fetchFn?: PortalFetch) {
  return portalRequest<Item<ClientTicket>>(ticketPath(number), { fetchFn }).then((body) => body.data)
}

export function listClientTicketMessages(number: string, page: number, fetchFn?: PortalFetch) {
  return portalRequest<ClientPage<ClientTicketMessage>>(`${ticketPath(number)}/messages`, {
    query: { page: page > 1 ? page : undefined, limit: SUPPORT_MESSAGE_PAGE_SIZE },
    fetchFn,
  })
}

/** The body carries only what the user typed; organization and sender come from the session. */
export function createClientTicket(input: NewClientTicket, fetchFn?: PortalFetch) {
  return portalRequest<Item<ClientTicket>>('/api/v1/client/support/tickets', {
    method: 'POST',
    body: { subject: input.subject.trim(), category: input.category, priority: input.priority, message: input.message.trim() },
    fetchFn,
  }).then((body) => body.data)
}

export function replyToClientTicket(number: string, body: string, fetchFn?: PortalFetch) {
  return portalRequest<Item<ClientTicketMessage>>(`${ticketPath(number)}/messages`, {
    method: 'POST',
    body: { body: body.trim() },
    fetchFn,
  }).then((response) => response.data)
}

export function changeClientTicketStatus(number: string, status: TicketStatus, fetchFn?: PortalFetch) {
  return portalRequest<Item<ClientTicket>>(`${ticketPath(number)}/status`, { method: 'PATCH', body: { status }, fetchFn }).then(
    (body) => body.data,
  )
}
