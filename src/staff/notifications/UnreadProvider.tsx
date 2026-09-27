import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useLocation } from 'react-router'
import { useStaffAuth } from '../auth/StaffAuthContext.ts'
import { StaffApiError } from '../lib/errors.ts'
import { listStaffNotifications } from './api.ts'
import { StaffUnreadContext } from './UnreadContext.ts'

/** Unread count for the header, loaded on navigation and after read actions. No timer, no socket. */
export function StaffUnreadProvider({ children }: { children: ReactNode }) {
  const { pathname } = useLocation()
  const { session, handleUnauthorized } = useStaffAuth()
  const [unread, setUnread] = useState(0)
  const [tick, setTick] = useState(0)
  const userId = session?.id

  useEffect(() => {
    if (!userId) return
    let cancelled = false
    listStaffNotifications({ limit: 1, unreadOnly: true })
      .then((page) => {
        if (!cancelled) setUnread(page.meta.unread)
      })
      .catch((caught: unknown) => {
        if (cancelled) return
        if (caught instanceof StaffApiError && caught.status === 401) handleUnauthorized()
      })
    return () => {
      cancelled = true
    }
  }, [handleUnauthorized, pathname, tick, userId])

  const refresh = useCallback(() => setTick((value) => value + 1), [])
  const value = useMemo(() => ({ unread, refresh }), [unread, refresh])
  return <StaffUnreadContext.Provider value={value}>{children}</StaffUnreadContext.Provider>
}
