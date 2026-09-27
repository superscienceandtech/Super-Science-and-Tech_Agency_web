import type { Pool } from '../db/pool.ts'
import type { PageInput } from '../repositories/crmQuery.ts'
import { notFoundError } from '../validation/errors.ts'
import {
  getNotification,
  listNotificationsPage,
  loadPreferences,
  markAllNotificationsRead,
  markNotificationRead,
  savePreferences,
  type NotificationOwner,
  type PreferenceOwner,
} from './notificationRepository.ts'
import { NOTIFICATION_CATEGORIES, type Notification, type NotificationCategory } from './types.ts'

/** Client DTO: no internal ticket or organization identifiers. Links use the ticket number. */
function toClientNotification(notification: Notification) {
  return {
    id: notification.id,
    type: notification.type,
    category: notification.category,
    title: notification.title,
    body: notification.body,
    createdAt: notification.createdAt,
    readAt: notification.readAt,
    ticketNumber: notification.ticketNumber,
  }
}

function toStaffNotification(notification: Notification) {
  return {
    id: notification.id,
    type: notification.type,
    category: notification.category,
    title: notification.title,
    body: notification.body,
    createdAt: notification.createdAt,
    readAt: notification.readAt,
    organizationName: notification.organizationName,
    ticketId: notification.supportTicketId,
    ticketNumber: notification.ticketNumber,
  }
}

const present = (owner: NotificationOwner) => (owner.kind === 'CLIENT' ? toClientNotification : toStaffNotification)

export async function listInbox(pool: Pool, owner: NotificationOwner, filters: { unread?: boolean }, page: PageInput) {
  const result = await listNotificationsPage(pool, owner, filters, page)
  return {
    data: result.rows.map(present(owner)),
    meta: { page: page.page, limit: page.limit, total: result.total, unread: result.unread },
  }
}

export async function getInboxItem(pool: Pool, owner: NotificationOwner, id: string) {
  const notification = await getNotification(pool, owner, id)
  if (!notification) throw notFoundError('Notification not found.')
  return present(owner)(notification)
}

export async function readInboxItem(pool: Pool, owner: NotificationOwner, id: string) {
  if (!(await markNotificationRead(pool, owner, id))) throw notFoundError('Notification not found.')
  return getInboxItem(pool, owner, id)
}

export async function readAllInbox(pool: Pool, owner: NotificationOwner) {
  return { updated: await markAllNotificationsRead(pool, owner) }
}

export async function getPreferences(pool: Pool, owner: PreferenceOwner) {
  const stored = await loadPreferences(pool, owner)
  return NOTIFICATION_CATEGORIES.map((category) => ({ category, inApp: stored.get(category) ?? true }))
}

export async function updatePreferences(
  pool: Pool,
  owner: PreferenceOwner,
  preferences: Array<{ category: NotificationCategory; inApp: boolean }>,
) {
  await savePreferences(pool, owner, preferences)
  return getPreferences(pool, owner)
}
