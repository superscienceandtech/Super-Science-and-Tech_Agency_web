import { staffRequest, type StaffFetch } from '../api/client.ts'
import type { PageMeta } from '../types.ts'

export type StaffNotification = {
  id: string
  type: 'SUPPORT_TICKET_CREATED' | 'SUPPORT_TICKET_ASSIGNED' | 'SUPPORT_TICKET_REPLY' | 'SUPPORT_TICKET_STATUS_CHANGED'
  category: 'SUPPORT'
  title: string
  body: string
  createdAt: string
  readAt: string | null
  organizationName: string
  ticketId: string | null
  ticketNumber: string | null
}

export type StaffNotificationPage = { data: StaffNotification[]; meta: PageMeta & { unread: number } }
export type NotificationPreference = { category: 'SUPPORT'; inApp: boolean }

export const STAFF_NOTIFICATION_PAGE_SIZE = 20

/** The recipient is always the signed-in staff member; no request field names an owner. */
export function listStaffNotifications(
  options: { page?: number; unreadOnly?: boolean; limit?: number } = {},
  fetchFn?: StaffFetch,
) {
  const page = options.page ?? 1
  return staffRequest<StaffNotificationPage>('/api/v1/staff/notifications', {
    query: {
      page: page > 1 ? page : undefined,
      limit: options.limit ?? STAFF_NOTIFICATION_PAGE_SIZE,
      unread: options.unreadOnly ? 'true' : undefined,
    },
    fetchFn,
  })
}

export function markStaffNotificationRead(id: string, fetchFn?: StaffFetch) {
  return staffRequest<{ data: StaffNotification }>(`/api/v1/staff/notifications/${encodeURIComponent(id)}/read`, {
    method: 'POST',
    fetchFn,
  }).then((body) => body.data)
}

export function markAllStaffNotificationsRead(fetchFn?: StaffFetch) {
  return staffRequest<{ data: { updated: number } }>('/api/v1/staff/notifications/read-all', { method: 'POST', fetchFn }).then(
    (body) => body.data,
  )
}

export function getStaffNotificationPreferences(fetchFn?: StaffFetch) {
  return staffRequest<{ data: NotificationPreference[] }>('/api/v1/staff/notification-preferences', { fetchFn }).then(
    (body) => body.data,
  )
}

export function updateStaffNotificationPreferences(preferences: NotificationPreference[], fetchFn?: StaffFetch) {
  return staffRequest<{ data: NotificationPreference[] }>('/api/v1/staff/notification-preferences', {
    method: 'PATCH',
    body: { preferences },
    fetchFn,
  }).then((body) => body.data)
}
