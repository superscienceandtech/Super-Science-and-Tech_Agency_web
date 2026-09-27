import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useLocation } from 'react-router'
import { useClientAuth } from '../auth/ClientAuthContext.ts'
import { PortalApiError } from '../lib/errors.ts'
import { listClientNotifications } from './api.ts'
import { PortalUnreadContext } from './UnreadContext.ts'

/**
 * Unread count for the header. Loaded on navigation, organization change, and after read actions.
 * There is no timer: in-app notifications appear the next time the user moves around the portal.
 */
export function PortalUnreadProvider({ children }: { children: ReactNode }) {
  const { pathname } = useLocation()
  const { scopeKey, session, handleUnauthorized } = useClientAuth()
  const [unread, setUnread] = useState(0)
  const [tick, setTick] = useState(0)
  const hasOrganization = Boolean(session?.activeOrganization)

  useEffect(() => {
    if (!hasOrganization) return
    let cancelled = false
    listClientNotifications({ limit: 1, unreadOnly: true })
      .then((page) => {
        if (!cancelled) setUnread(page.meta.unread)
      })
      .catch((caught: unknown) => {
        if (cancelled) return
        if (caught instanceof PortalApiError && caught.status === 401) handleUnauthorized()
      })
    return () => {
      cancelled = true
    }
  }, [handleUnauthorized, hasOrganization, pathname, scopeKey, tick])

  const refresh = useCallback(() => setTick((value) => value + 1), [])
  const value = useMemo(() => ({ unread: hasOrganization ? unread : 0, refresh }), [hasOrganization, unread, refresh])
  return <PortalUnreadContext.Provider value={value}>{children}</PortalUnreadContext.Provider>
}
