import type { TicketCategory, TicketPriority, TicketStatus } from '../../lib/supportFormat.ts'

export type StaffTicket = {
  id: string
  ticketNumber: string
  organizationId: string
  organizationName: string
  subject: string
  status: TicketStatus
  priority: TicketPriority
  category: TicketCategory
  creator: { type: 'CLIENT' | 'STAFF'; name: string | null }
  assignee: { id: string; displayName: string | null } | null
  createdAt: string
  updatedAt: string
  lastMessageAt: string
  resolvedAt: string | null
  closedAt: string | null
  messageCount: number
  acceptsReplies: boolean
  allowedStatuses: TicketStatus[]
}

export type StaffTicketMessage = {
  id: string
  senderType: 'CLIENT' | 'STAFF'
  senderName: string | null
  body: string
  createdAt: string
}

export type SupportAssignee = { id: string; displayName: string }

export type StaffTicketFilters = {
  q: string
  status: string
  priority: string
  category: string
  assignee: string
  organizationId: string
}
