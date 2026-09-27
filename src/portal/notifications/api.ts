import { portalRequest, type PortalFetch } from '../api/client.ts'
import type { PageMeta } from '../types.ts'

export type ClientNotification = {
  id: string
  type: 'SUPPORT_TICKET_CREATED' | 'SUPPORT_TICKET_ASSIGNED' | 'SUPPORT_TICKET_REPLY' | 'SUPPORT_TICKET_STATUS_CHANGED'
  category: 'SUPPORT'
  title: string
  body: string
  createdAt: string
  readAt: string | null
  ticketNumber: string | null
}

export type NotificationPage = { data: ClientNotification[]; meta: PageMeta & { unread: number } }
export type NotificationPreference = { category: 'SUPPORT'; inApp: boolean }

export const NOTIFICATION_PAGE_SIZE = 20

/** The recipient is always the signed-in client; no request field names an owner. */
export function listClientNotifications(
  options: { page?: number; unreadOnly?: boolean; limit?: number } = {},
  fetchFn?: PortalFetch,
) {
  const page = options.page ?? 1
  return portalRequest<NotificationPage>('/api/v1/client/notifications', {
    query: {
      page: page > 1 ? page : undefined,
      limit: options.limit ?? NOTIFICATION_PAGE_SIZE,
      unread: options.unreadOnly ? 'true' : undefined,
    },
    fetchFn,
  })
}

export function markClientNotificationRead(id: string, fetchFn?: PortalFetch) {
  return portalRequest<{ data: ClientNotification }>(`/api/v1/client/notifications/${encodeURIComponent(id)}/read`, {
    method: 'POST',
    fetchFn,
  }).then((body) => body.data)
}

export function markAllClientNotificationsRead(fetchFn?: PortalFetch) {
  return portalRequest<{ data: { updated: number } }>('/api/v1/client/notifications/read-all', { method: 'POST', fetchFn }).then(
    (body) => body.data,
  )
}

export function getClientNotificationPreferences(fetchFn?: PortalFetch) {
  return portalRequest<{ data: NotificationPreference[] }>('/api/v1/client/notification-preferences', { fetchFn }).then(
    (body) => body.data,
  )
}

export function updateClientNotificationPreferences(preferences: NotificationPreference[], fetchFn?: PortalFetch) {
  return portalRequest<{ data: NotificationPreference[] }>('/api/v1/client/notification-preferences', {
    method: 'PATCH',
    body: { preferences },
    fetchFn,
  }).then((body) => body.data)
}
