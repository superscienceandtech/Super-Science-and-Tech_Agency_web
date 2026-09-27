import { conflictError } from '../validation/errors.ts'
import type { TicketStatus } from './types.ts'

/**
 * The only status changes the API accepts. Anything else is a 409.
 * CLOSED is terminal: a follow-up after closure is a new ticket, so closed history stays immutable.
 */
export const TICKET_TRANSITIONS: Record<TicketStatus, readonly TicketStatus[]> = {
  NEW: ['OPEN', 'CLOSED'],
  OPEN: ['PENDING', 'RESOLVED', 'CLOSED'],
  PENDING: ['OPEN', 'RESOLVED', 'CLOSED'],
  RESOLVED: ['OPEN', 'CLOSED'],
  CLOSED: [],
}

/** Clients with portal.support.update may close a ticket or reopen a resolved one, nothing else. */
const CLIENT_REQUESTABLE: readonly TicketStatus[] = ['OPEN', 'CLOSED']

export function canTransition(from: TicketStatus, to: TicketStatus): boolean {
  return TICKET_TRANSITIONS[from].includes(to)
}

export function assertTicketTransition(from: TicketStatus, to: TicketStatus) {
  if (!canTransition(from, to)) throw conflictError(`A ticket cannot move from ${from} to ${to}.`)
}

export function staffNextStatuses(from: TicketStatus): TicketStatus[] {
  return [...TICKET_TRANSITIONS[from]]
}

export function clientNextStatuses(from: TicketStatus): TicketStatus[] {
  return TICKET_TRANSITIONS[from].filter(
    (to) => CLIENT_REQUESTABLE.includes(to) && (to !== 'OPEN' || from === 'RESOLVED'),
  )
}

export function assertClientTransition(from: TicketStatus, to: TicketStatus) {
  if (!clientNextStatuses(from).includes(to)) throw conflictError(`A ticket cannot move from ${from} to ${to}.`)
}

/**
 * Status implied by a new reply, applied through the same table:
 * the first staff reply opens a NEW ticket; a client reply reopens a PENDING or RESOLVED one.
 */
export function statusAfterReply(current: TicketStatus, sender: 'CLIENT' | 'STAFF'): TicketStatus {
  if (current === 'CLOSED') throw conflictError('Closed tickets cannot receive replies. Open a new ticket instead.')
  if (sender === 'STAFF' && current === 'NEW') return 'OPEN'
  if (sender === 'CLIENT' && (current === 'PENDING' || current === 'RESOLVED')) return 'OPEN'
  return current
}
