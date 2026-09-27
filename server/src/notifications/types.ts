export const NOTIFICATION_CATEGORIES = ['SUPPORT'] as const
export type NotificationCategory = (typeof NOTIFICATION_CATEGORIES)[number]

/**
 * The complete registry of in-app notification types. The database CHECK constraint lists the same keys.
 * Adding a type means adding it here, to that constraint, and to a recipient rule in its domain.
 */
export const NOTIFICATION_TYPES = {
  SUPPORT_TICKET_CREATED: { category: 'SUPPORT' },
  SUPPORT_TICKET_ASSIGNED: { category: 'SUPPORT' },
  SUPPORT_TICKET_REPLY: { category: 'SUPPORT' },
  SUPPORT_TICKET_STATUS_CHANGED: { category: 'SUPPORT' },
} as const satisfies Record<string, { category: NotificationCategory }>

export type NotificationType = keyof typeof NOTIFICATION_TYPES

export type NotificationRecipient = { type: 'CLIENT'; clientUserId: string } | { type: 'STAFF'; staffUserId: string }

export type NotificationRequest = {
  recipients: NotificationRecipient[]
  organizationId: string
  type: NotificationType
  title: string
  body: string
  supportTicketId?: string
  /** Identifies the business event; together with the recipient it is unique, so retries never duplicate. */
  eventKey: string
}

export type Notification = {
  id: string
  createdAt: string
  readAt: string | null
  type: NotificationType
  category: NotificationCategory
  title: string
  body: string
  organizationId: string
  organizationName: string
  supportTicketId: string | null
  ticketNumber: string | null
}
