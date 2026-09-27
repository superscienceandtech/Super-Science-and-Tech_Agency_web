/**
 * Display helpers for support tickets. Which status changes are allowed always comes from the API
 * (`allowedStatuses`); nothing here decides what a user may do.
 */
export const TICKET_STATUSES = ['NEW', 'OPEN', 'PENDING', 'RESOLVED', 'CLOSED'] as const
export const TICKET_PRIORITIES = ['LOW', 'NORMAL', 'HIGH', 'URGENT'] as const
export const CLIENT_TICKET_PRIORITIES = ['LOW', 'NORMAL', 'HIGH'] as const
export const TICKET_CATEGORIES = ['GENERAL', 'PROJECT', 'TECHNICAL', 'BILLING', 'ACCESS', 'OTHER'] as const

export type TicketStatus = (typeof TICKET_STATUSES)[number]
export type TicketPriority = (typeof TICKET_PRIORITIES)[number]
export type TicketCategory = (typeof TICKET_CATEGORIES)[number]

export type SupportAudience = 'client' | 'staff'
export type SupportTone = 'neutral' | 'active' | 'done' | 'hold' | 'stop'

const STATUS_LABELS: Record<SupportAudience, Record<TicketStatus, string>> = {
  client: { NEW: 'Received', OPEN: 'In progress', PENDING: 'Waiting on you', RESOLVED: 'Resolved', CLOSED: 'Closed' },
  staff: { NEW: 'New', OPEN: 'Open', PENDING: 'Pending client', RESOLVED: 'Resolved', CLOSED: 'Closed' },
}

const CATEGORY_LABELS: Record<TicketCategory, string> = {
  GENERAL: 'General question',
  PROJECT: 'Project',
  TECHNICAL: 'Technical issue',
  BILLING: 'Billing',
  ACCESS: 'Access and accounts',
  OTHER: 'Other',
}

const TONES: Record<TicketStatus, SupportTone> = {
  NEW: 'active',
  OPEN: 'active',
  PENDING: 'hold',
  RESOLVED: 'done',
  CLOSED: 'neutral',
}

function isOneOf<T extends string>(values: readonly T[], value: string): value is T {
  return (values as readonly string[]).includes(value)
}

export function ticketStatusLabel(status: string, audience: SupportAudience): string {
  return isOneOf(TICKET_STATUSES, status) ? STATUS_LABELS[audience][status] : status
}

export function ticketTone(status: string): SupportTone {
  return isOneOf(TICKET_STATUSES, status) ? TONES[status] : 'neutral'
}

export function priorityLabel(priority: string): string {
  return priority.charAt(0) + priority.slice(1).toLowerCase()
}

export function categoryLabel(category: string): string {
  return isOneOf(TICKET_CATEGORIES, category) ? CATEGORY_LABELS[category] : category
}

/** Button text for a status the API has already said is allowed. */
export function statusActionLabel(from: string, to: string, audience: SupportAudience): string {
  if (to === 'CLOSED') return 'Close ticket'
  if (to === 'RESOLVED') return 'Mark resolved'
  if (to === 'PENDING') return 'Wait on client'
  if (to === 'OPEN') return from === 'NEW' ? 'Start work' : audience === 'client' ? 'Reopen ticket' : 'Reopen'
  return `Move to ${ticketStatusLabel(to, audience)}`
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return 'Not set'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return 'Not set'
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date)
}

/** "3 unread" style count for badges; capped so the badge width stays stable. */
export function unreadBadgeText(count: number): string {
  if (count <= 0) return ''
  return count > 99 ? '99+' : String(count)
}

export function unreadAccessibleLabel(count: number): string {
  if (count <= 0) return 'Notifications, none unread'
  return `Notifications, ${count} unread`
}
