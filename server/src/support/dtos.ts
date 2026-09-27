import { clientNextStatuses, staffNextStatuses } from './transitions.ts'
import type { Ticket, TicketMessage } from './types.ts'

/** Shown to clients instead of individual staff names. */
export const SUPPORT_TEAM_LABEL = 'Support team'

/**
 * allowedStatuses comes from the backend state machine and the caller's permissions,
 * so the UI renders exactly the actions the API will accept and never keeps its own copy.
 */
export function toStaffTicket(ticket: Ticket, options: { canUpdate: boolean }) {
  return {
    id: ticket.id,
    ticketNumber: ticket.ticketNumber,
    organizationId: ticket.organizationId,
    organizationName: ticket.organizationName,
    subject: ticket.subject,
    status: ticket.status,
    priority: ticket.priority,
    category: ticket.category,
    creator: { type: ticket.creatorType, name: ticket.creatorName },
    assignee: ticket.assignedStaffUserId ? { id: ticket.assignedStaffUserId, displayName: ticket.assigneeName } : null,
    createdAt: ticket.createdAt,
    updatedAt: ticket.updatedAt,
    lastMessageAt: ticket.lastMessageAt,
    resolvedAt: ticket.resolvedAt,
    closedAt: ticket.closedAt,
    messageCount: ticket.messageCount,
    acceptsReplies: ticket.status !== 'CLOSED',
    allowedStatuses: options.canUpdate ? staffNextStatuses(ticket.status) : [],
  }
}

export function toStaffMessage(message: TicketMessage) {
  return {
    id: message.id,
    senderType: message.senderType,
    senderName: message.senderName,
    body: message.body,
    createdAt: message.createdAt,
  }
}

/** Client DTO: keyed by ticket number, with no UUIDs, staff identities, assignment, or organization ids. */
export function toClientTicket(ticket: Ticket, options: { canUpdate: boolean }) {
  return {
    number: ticket.ticketNumber,
    subject: ticket.subject,
    status: ticket.status,
    priority: ticket.priority,
    category: ticket.category,
    openedBy: ticket.creatorType === 'STAFF' ? SUPPORT_TEAM_LABEL : (ticket.creatorName ?? 'Former member'),
    createdAt: ticket.createdAt,
    updatedAt: ticket.updatedAt,
    lastMessageAt: ticket.lastMessageAt,
    resolvedAt: ticket.resolvedAt,
    closedAt: ticket.closedAt,
    messageCount: ticket.messageCount,
    acceptsReplies: ticket.status !== 'CLOSED',
    allowedStatuses: options.canUpdate ? clientNextStatuses(ticket.status) : [],
  }
}

export function toClientMessage(message: TicketMessage, position: number, clientUserId: string) {
  return {
    position,
    senderType: message.senderType,
    senderName: message.senderType === 'STAFF' ? SUPPORT_TEAM_LABEL : (message.senderName ?? 'Former member'),
    mine: message.senderType === 'CLIENT' && message.senderClientUserId === clientUserId,
    body: message.body,
    createdAt: message.createdAt,
  }
}
