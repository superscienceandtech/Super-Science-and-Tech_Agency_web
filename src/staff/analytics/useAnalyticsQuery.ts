import { useCallback, useEffect, useRef, useState } from 'react'
import { useStaffAuth } from '../auth/StaffAuthContext.ts'
import { StaffApiError, userSafeError } from '../lib/errors.ts'

export type AnalyticsStatus = 'loading' | 'ready' | 'error' | 'denied' | 'invalid'

export type AnalyticsState<T> = {
  status: AnalyticsStatus
  data: T | null
  message: string | null
  reload: () => void
}

type Settled<T> = { requestKey: string; status: Exclude<AnalyticsStatus, 'loading'>; data: T | null; message: string | null }

/** 403 means the role cannot read this area, 400 means the period or organization was refused. */
export function analyticsFailure(error: unknown): { status: Exclude<AnalyticsStatus, 'loading' | 'ready'>; message: string } {
  if (error instanceof StaffApiError && error.status === 403) {
    return { status: 'denied', message: 'Your staff role does not include this analytics area.' }
  }
  if (error instanceof StaffApiError && error.status === 400) return { status: 'invalid', message: error.message }
  return { status: 'error', message: userSafeError(error) }
}

/** Loads once per key. There is no polling: figures refresh when the period, scope, or page changes. */
export function useAnalyticsQuery<T>(key: string, load: () => Promise<T>): AnalyticsState<T> {
  const { handleUnauthorized } = useStaffAuth()
  const [tick, setTick] = useState(0)
  const [settled, setSettled] = useState<Settled<T> | null>(null)
  const loadRef = useRef(load)
  const requestKey = `${key}#${tick}`

  useEffect(() => {
    loadRef.current = load
  }, [load])

  const reload = useCallback(() => setTick((value) => value + 1), [])

  useEffect(() => {
    let cancelled = false
    void loadRef.current()
      .then((data) => {
        if (!cancelled) setSettled({ requestKey, status: 'ready', data, message: null })
      })
      .catch((caught: unknown) => {
        if (cancelled) return
        if (caught instanceof StaffApiError && caught.status === 401) {
          handleUnauthorized()
          return
        }
        const failure = analyticsFailure(caught)
        setSettled({ requestKey, status: failure.status, data: null, message: failure.message })
      })
    return () => {
      cancelled = true
    }
  }, [handleUnauthorized, requestKey])

  if (!settled || settled.requestKey !== requestKey) return { status: 'loading', data: null, message: null, reload }
  return { status: settled.status, data: settled.data, message: settled.message, reload }
}
