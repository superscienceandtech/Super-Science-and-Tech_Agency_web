export const TICKET_STATUSES = ['NEW', 'OPEN', 'PENDING', 'RESOLVED', 'CLOSED'] as const
export type TicketStatus = (typeof TICKET_STATUSES)[number]

export const TICKET_PRIORITIES = ['LOW', 'NORMAL', 'HIGH', 'URGENT'] as const
export type TicketPriority = (typeof TICKET_PRIORITIES)[number]

/** Clients state their urgency when opening a ticket; URGENT is a staff triage decision. */
export const CLIENT_TICKET_PRIORITIES = ['LOW', 'NORMAL', 'HIGH'] as const

export const TICKET_CATEGORIES = ['GENERAL', 'PROJECT', 'TECHNICAL', 'BILLING', 'ACCESS', 'OTHER'] as const
export type TicketCategory = (typeof TICKET_CATEGORIES)[number]

export type SenderType = 'CLIENT' | 'STAFF'

export type Ticket = {
  id: string
  createdAt: string
  updatedAt: string
  organizationId: string
  organizationName: string
  ticketNumber: string
  subject: string
  status: TicketStatus
  priority: TicketPriority
  category: TicketCategory
  creatorType: SenderType
  createdByClientUserId: string | null
  createdByStaffUserId: string | null
  creatorName: string | null
  assignedStaffUserId: string | null
  assigneeName: string | null
  lastMessageAt: string
  resolvedAt: string | null
  closedAt: string | null
  messageCount: number
}

export type TicketMessage = {
  id: string
  createdAt: string
  ticketId: string
  senderType: SenderType
  senderClientUserId: string | null
  senderStaffUserId: string | null
  senderName: string | null
  body: string
}
