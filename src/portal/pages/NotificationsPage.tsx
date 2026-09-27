import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { PageMeta } from '../../components/seo/PageMeta.tsx'
import { formatDateTime } from '../../lib/supportFormat.ts'
import { useClientAuth } from '../auth/ClientAuthContext.ts'
import { ClientPager } from '../commercial/components.tsx'
import { EmptyState } from '../components/EmptyState.tsx'
import { ErrorState } from '../components/ErrorState.tsx'
import { LoadingState } from '../components/LoadingState.tsx'
import { StatusBadge } from '../components/StatusBadge.tsx'
import { usePortalQuery } from '../hooks/usePortalQuery.ts'
import { PortalApiError, userSafeError } from '../lib/errors.ts'
import { canReadSupport } from '../lib/permissions.ts'
import {
  getClientNotificationPreferences,
  listClientNotifications,
  markAllClientNotificationsRead,
  markClientNotificationRead,
  updateClientNotificationPreferences,
  type ClientNotification,
} from '../notifications/api.ts'
import { usePortalUnread } from '../notifications/UnreadContext.ts'

export function NotificationsPage() {
  const { session } = useClientAuth()
  return (
    <section className="portal-page">
      <PageMeta path="/portal/notifications" />
      <p className="portal-kicker">Account</p>
      <h1>Notifications</h1>
      <p className="portal-lede">
        Updates about your organization&apos;s support tickets. Notifications are shown here in the portal only; nothing is sent by
        email or text message.
      </p>
      {session?.activeOrganization ? (
        <>
          <NotificationList />
          <Preferences />
        </>
      ) : (
        <EmptyState title="No organization selected" body="Choose an organization to see its notifications." />
      )}
    </section>
  )
}

function NotificationList() {
  const { session, scopeKey, handleUnauthorized } = useClientAuth()
  const { unread, refresh } = usePortalUnread()
  const [page, setPage] = useState(1)
  const [unreadOnly, setUnreadOnly] = useState(false)
  const [version, setVersion] = useState(0)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [readIds, setReadIds] = useState<Set<string>>(new Set())
  const query = usePortalQuery(
    `client-notifications:${scopeKey}:${page}:${unreadOnly}:${version}`,
    () => listClientNotifications({ page, unreadOnly }),
    (value) => value.data.length === 0,
  )
  const canOpenTickets = canReadSupport(session)

  const run = async (action: () => Promise<unknown>, message: string) => {
    setError(null)
    try {
      await action()
      setNotice(message)
      refresh()
      return true
    } catch (caught) {
      if (caught instanceof PortalApiError && caught.status === 401) handleUnauthorized()
      else setError(userSafeError(caught))
      return false
    }
  }

  const markRead = async (item: ClientNotification) => {
    if (await run(() => markClientNotificationRead(item.id), `Marked “${item.title}” as read.`)) {
      setReadIds((current) => new Set(current).add(item.id))
    }
  }

  const markAll = async () => {
    if (await run(() => markAllClientNotificationsRead(), 'All notifications are marked as read.')) {
      setReadIds(new Set())
      setVersion((value) => value + 1)
    }
  }

  const items = (query.data?.data ?? []).map((item) =>
    readIds.has(item.id) && !item.readAt ? { ...item, readAt: new Date().toISOString() } : item,
  )

  return (
    <>
      <div className="portal-toolbar">
        <label className="portal-check">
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
        <button className="button button-small" type="button" disabled={unread === 0} onClick={() => void markAll()}>
          Mark all as read
        </button>
      </div>
      <p className="portal-status-message" role="status" aria-live="polite">
        {notice}
      </p>
      {error ? (
        <p className="portal-inline-error" role="alert">
          {error}
        </p>
      ) : null}
      {query.status === 'loading' && !query.data ? (
        <LoadingState label="Loading notifications" />
      ) : query.status === 'error' ? (
        <ErrorState message={query.error ?? 'Notifications could not be loaded.'} onRetry={query.reload} />
      ) : items.length === 0 ? (
        <EmptyState
          title={unreadOnly ? 'No unread notifications' : 'No notifications yet'}
          body="Support updates for this organization will appear here."
        />
      ) : (
        <>
          <ul className="portal-card-list" aria-label="Notifications, newest first">
            {items.map((item) => (
              <li key={item.id} className={item.readAt ? 'portal-card portal-notification' : 'portal-card portal-notification is-unread'}>
                <div className="portal-card-head">
                  <h2>{item.title}</h2>
                  <StatusBadge label={item.readAt ? 'Read' : 'Unread'} tone={item.readAt ? 'neutral' : 'active'} />
                </div>
                <p>{item.body}</p>
                <p className="portal-meta">
                  <time dateTime={item.createdAt}>{formatDateTime(item.createdAt)}</time>
                </p>
                <div className="portal-actions">
                  {item.ticketNumber && canOpenTickets ? (
                    <Link
                      className="portal-button-quiet"
                      to={`/portal/support/${item.ticketNumber}`}
                      onClick={() => {
                        if (!item.readAt) void markClientNotificationRead(item.id).then(refresh, () => {})
                      }}
                    >
                      View ticket {item.ticketNumber}
                    </Link>
                  ) : null}
                  {!item.readAt ? (
                    <button className="portal-button-quiet" type="button" onClick={() => void markRead(item)}>
                      Mark as read<span className="visually-hidden">: {item.title}</span>
                    </button>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
          {query.data ? <ClientPager meta={query.data.meta} onPage={setPage} label="Notifications" /> : null}
        </>
      )}
    </>
  )
}

function Preferences() {
  const { scopeKey, handleUnauthorized } = useClientAuth()
  const query = usePortalQuery(`client-notification-preferences:${scopeKey}`, getClientNotificationPreferences, () => false)
  const [override, setOverride] = useState<boolean | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState<string | null>(null)
  const stored = query.data?.find((preference) => preference.category === 'SUPPORT')?.inApp ?? true
  const enabled = override ?? stored

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const saved = await updateClientNotificationPreferences([{ category: 'SUPPORT', inApp: enabled }])
      setOverride(saved.find((preference) => preference.category === 'SUPPORT')?.inApp ?? enabled)
      setMessage('Notification preferences saved.')
    } catch (caught) {
      if (caught instanceof PortalApiError && caught.status === 401) handleUnauthorized()
      else setError(userSafeError(caught))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="portal-panel portal-preferences" aria-labelledby="notification-preferences-title">
      <h2 id="notification-preferences-title">Preferences</h2>
      {query.status === 'loading' && !query.data ? (
        <LoadingState label="Loading preferences" />
      ) : query.status === 'error' ? (
        <ErrorState message={query.error ?? 'Preferences could not be loaded.'} onRetry={query.reload} />
      ) : (
        <form onSubmit={(event) => void onSubmit(event)}>
          <label className="portal-check">
            <input type="checkbox" checked={enabled} onChange={(event) => setOverride(event.target.checked)} />
            Show support ticket updates in Notifications
          </label>
          <p className="portal-meta">Turning this off stops new support notifications for you. Tickets stay available on the Support page.</p>
          <button className="button button-small" type="submit" disabled={busy}>
            {busy ? 'Saving…' : 'Save preferences'}
          </button>
          <p className="portal-status-message" role="status" aria-live="polite">
            {message}
          </p>
          {error ? (
            <p className="portal-inline-error" role="alert">
              {error}
            </p>
          ) : null}
        </form>
      )}
    </section>
  )
}
