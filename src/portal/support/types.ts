import type { TicketCategory, TicketPriority, TicketStatus } from '../../lib/supportFormat.ts'

/** Client ticket DTO: keyed by ticket number, no internal ids or staff identities. */
export type ClientTicket = {
  number: string
  subject: string
  status: TicketStatus
  priority: TicketPriority
  category: TicketCategory
  openedBy: string
  createdAt: string
  updatedAt: string
  lastMessageAt: string
  resolvedAt: string | null
  closedAt: string | null
  messageCount: number
  acceptsReplies: boolean
  allowedStatuses: TicketStatus[]
}

export type ClientTicketMessage = {
  position: number
  senderType: 'CLIENT' | 'STAFF'
  senderName: string
  mine: boolean
  body: string
  createdAt: string
}

export type NewClientTicket = {
  subject: string
  category: TicketCategory
  priority: 'LOW' | 'NORMAL' | 'HIGH'
  message: string
}
