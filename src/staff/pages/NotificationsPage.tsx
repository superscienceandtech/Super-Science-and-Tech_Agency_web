import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { PageMeta } from '../../components/seo/PageMeta.tsx'
import { formatDateTime } from '../../lib/supportFormat.ts'
import { useStaffAuth } from '../auth/StaffAuthContext.ts'
import { EmptyState } from '../components/EmptyState.tsx'
import { ErrorState } from '../components/ErrorState.tsx'
import { FormFeedback } from '../components/FormFeedback.tsx'
import { LoadingState } from '../components/LoadingState.tsx'
import { Pager } from '../components/Pager.tsx'
import { StatusBadge } from '../components/StatusBadge.tsx'
import { useStaffQuery } from '../hooks/useStaffQuery.ts'
import { useSubmit } from '../hooks/useSubmit.ts'
import { canReadSupport } from '../lib/permissions.ts'
import {
  getStaffNotificationPreferences,
  listStaffNotifications,
  markAllStaffNotificationsRead,
  markStaffNotificationRead,
  updateStaffNotificationPreferences,
  type StaffNotification,
} from '../notifications/api.ts'
import { useStaffUnread } from '../notifications/UnreadContext.ts'

export function NotificationsPage() {
  return (
    <section className="staff-page">
      <PageMeta path="/staff/notifications" />
      <p className="staff-kicker">Inbox</p>
      <h1>Notifications</h1>
      <p className="staff-lede">
        In-app updates about support tickets in your organizations. Nothing is sent by email, text message, or push.
      </p>
      <NotificationList />
      <Preferences />
    </section>
  )
}

function NotificationList() {
  const { session } = useStaffAuth()
  const { unread, refresh } = useStaffUnread()
  const [page, setPage] = useState(1)
  const [unreadOnly, setUnreadOnly] = useState(false)
  const [version, setVersion] = useState(0)
  const [readIds, setReadIds] = useState<Set<string>>(new Set())
  const action = useSubmit()
  const query = useStaffQuery(
    `staff-notifications:${page}:${unreadOnly}:${version}`,
    () => listStaffNotifications({ page, unreadOnly }),
    (value) => value.data.length === 0,
  )
  const canOpenTickets = canReadSupport(session)

  const markRead = async (item: StaffNotification) => {
    if (await action.submit(() => markStaffNotificationRead(item.id), `Marked “${item.title}” as read.`)) {
      setReadIds((current) => new Set(current).add(item.id))
      refresh()
    }
  }

  const markAll = async () => {
    if (await action.submit(() => markAllStaffNotificationsRead(), 'All notifications are marked as read.')) {
      setReadIds(new Set())
      setVersion((value) => value + 1)
      refresh()
    }
  }

  const items = (query.data?.data ?? []).map((item) =>
    readIds.has(item.id) && !item.readAt ? { ...item, readAt: new Date().toISOString() } : item,
  )

  return (
    <>
      <div className="staff-actions staff-toolbar">
        <label className="staff-check">
          <input
            type="checkbox"
            checked={unreadOnly}
            onChange={(event) => {
              setUnreadOnly(event.target.checked)
              setPage(1)
              setReadIds(new Set())
            }}
          />
          Show unread only
        </label>
        <button className="button button-small" type="button" disabled={unread === 0 || action.busy} onClick={() => void markAll()}>
          Mark all as read
        </button>
      </div>
      <FormFeedback error={action.error} success={action.success} />
      {query.status === 'loading' && !query.data ? <LoadingState label="Loading notifications" /> : null}
      {query.status === 'error' ? (
        <ErrorState message={query.error ?? 'Notifications could not be loaded.'} onRetry={query.reload} />
      ) : null}
      {query.status !== 'error' && query.data && items.length === 0 ? (
        <EmptyState
          title={unreadOnly ? 'No unread notifications' : 'No notifications yet'}
          message="Support updates for your organizations will appear here."
        />
      ) : null}
      {items.length > 0 ? (
        <>
          <ul className="staff-notification-list" aria-label="Notifications, newest first">
            {items.map((item) => (
              <li key={item.id} className={item.readAt ? 'staff-notification' : 'staff-notification is-unread'}>
                <div className="staff-page-head">
                  <h2>{item.title}</h2>
                  <StatusBadge label={item.readAt ? 'Read' : 'Unread'} />
                </div>
                <p>{item.body}</p>
                <p className="staff-meta">
                  {item.organizationName} · <time dateTime={item.createdAt}>{formatDateTime(item.createdAt)}</time>
                </p>
                <div className="staff-actions">
                  {item.ticketId && canOpenTickets ? (
                    <Link
                      className="button button-small staff-button-secondary"
                      to={`/staff/support/${item.ticketId}`}
                      onClick={() => {
                        if (!item.readAt) void markStaffNotificationRead(item.id).then(refresh, () => {})
                      }}
                    >
                      Open {item.ticketNumber ?? 'ticket'}
                    </Link>
                  ) : null}
                  {!item.readAt ? (
                    <button
                      className="button button-small staff-button-secondary"
                      type="button"
                      disabled={action.busy}
                      onClick={() => void markRead(item)}
                    >
                      Mark as read<span className="visually-hidden">: {item.title}</span>
                    </button>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
          {query.data ? <Pager meta={query.data.meta} onPage={setPage} label="Notifications" /> : null}
        </>
      ) : null}
    </>
  )
}

function Preferences() {
  const query = useStaffQuery('staff-notification-preferences', getStaffNotificationPreferences, () => false)
  const [override, setOverride] = useState<boolean | null>(null)
  const form = useSubmit()
  const stored = query.data?.find((preference) => preference.category === 'SUPPORT')?.inApp ?? true
  const enabled = override ?? stored

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault()
    await form.submit(() => updateStaffNotificationPreferences([{ category: 'SUPPORT', inApp: enabled }]), 'Preferences saved.')
  }

  return (
    <form className="staff-form staff-preferences" aria-labelledby="staff-preferences-title" onSubmit={(event) => void onSubmit(event)}>
      <h2 id="staff-preferences-title">Preferences</h2>
      {query.status === 'loading' && !query.data ? <LoadingState label="Loading preferences" /> : null}
      {query.status === 'error' ? <ErrorState message={query.error ?? 'Preferences could not be loaded.'} onRetry={query.reload} /> : null}
      {query.data ? (
        <>
          <label className="staff-check">
            <input type="checkbox" checked={enabled} onChange={(event) => setOverride(event.target.checked)} />
            Show support ticket updates in Notifications
          </label>
          <p className="staff-meta">Turning this off stops new support notifications for you only.</p>
          <FormFeedback error={form.error} success={form.success} />
          <button className="button button-small" type="submit" disabled={form.busy}>
            {form.busy ? 'Saving…' : 'Save preferences'}
          </button>
        </>
      ) : null}
    </form>
  )
}
