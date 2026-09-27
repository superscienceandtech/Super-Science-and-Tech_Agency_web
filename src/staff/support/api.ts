import { staffRequest, type StaffFetch } from '../api/client.ts'
import type { TicketCategory, TicketPriority, TicketStatus } from '../../lib/supportFormat.ts'
import type { ListQuery } from '../lib/paging.ts'
import type { Paged } from '../types.ts'
import type { StaffTicket, StaffTicketMessage, SupportAssignee } from './types.ts'

type Item<T> = { data: T }

export const STAFF_MESSAGE_PAGE_SIZE = 50

const BASE = '/api/v1/staff/support/tickets'
const ticketPath = (id: string) => `${BASE}/${encodeURIComponent(id)}`

export function listStaffTickets(query: ListQuery, fetchFn?: StaffFetch) {
  return staffRequest<Paged<StaffTicket>>(BASE, { query, fetchFn })
}

export function getStaffTicket(id: string, fetchFn?: StaffFetch) {
  return staffRequest<Item<StaffTicket>>(ticketPath(id), { fetchFn }).then((body) => body.data)
}

export function listStaffTicketMessages(id: string, page: number, fetchFn?: StaffFetch) {
  return staffRequest<Paged<StaffTicketMessage>>(`${ticketPath(id)}/messages`, {
    query: { page: page > 1 ? page : undefined, limit: STAFF_MESSAGE_PAGE_SIZE },
    fetchFn,
  })
}

/** The sender is the signed-in staff member; the body never names one. */
export function replyToStaffTicket(id: string, body: string, fetchFn?: StaffFetch) {
  return staffRequest<Item<StaffTicketMessage>>(`${ticketPath(id)}/messages`, {
    method: 'POST',
    body: { body: body.trim() },
    fetchFn,
  }).then((response) => response.data)
}

export function setStaffTicketStatus(id: string, status: TicketStatus, fetchFn?: StaffFetch) {
  return staffRequest<Item<StaffTicket>>(`${ticketPath(id)}/status`, { method: 'PATCH', body: { status }, fetchFn }).then(
    (body) => body.data,
  )
}

export function setStaffTicketPriority(id: string, priority: TicketPriority, fetchFn?: StaffFetch) {
  return staffRequest<Item<StaffTicket>>(`${ticketPath(id)}/priority`, { method: 'PATCH', body: { priority }, fetchFn }).then(
    (body) => body.data,
  )
}

export function setStaffTicketCategory(id: string, category: TicketCategory, fetchFn?: StaffFetch) {
  return staffRequest<Item<StaffTicket>>(`${ticketPath(id)}/category`, { method: 'PATCH', body: { category }, fetchFn }).then(
    (body) => body.data,
  )
}

export function listTicketAssignees(id: string, fetchFn?: StaffFetch) {
  return staffRequest<Item<SupportAssignee[]>>(`${ticketPath(id)}/assignees`, { fetchFn }).then((body) => body.data)
}

export function assignStaffTicket(id: string, assigneeId: string | null, fetchFn?: StaffFetch) {
  return staffRequest<Item<StaffTicket>>(`${ticketPath(id)}/assignment`, {
    method: 'PATCH',
    body: { assigneeId },
    fetchFn,
  }).then((body) => body.data)
}

export function createStaffTicket(
  input: { organizationId?: string; subject: string; category: TicketCategory; priority: TicketPriority; message: string },
  fetchFn?: StaffFetch,
) {
  return staffRequest<Item<StaffTicket>>(BASE, {
    method: 'POST',
    body: {
      ...(input.organizationId ? { organizationId: input.organizationId } : {}),
      subject: input.subject.trim(),
      category: input.category,
      priority: input.priority,
      message: input.message.trim(),
    },
    fetchFn,
  }).then((body) => body.data)
}
