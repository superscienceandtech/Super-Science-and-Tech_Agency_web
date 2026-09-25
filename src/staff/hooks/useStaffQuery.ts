import { useCallback, useEffect, useRef, useState } from 'react'
import { useStaffAuth } from '../auth/StaffAuthContext.ts'
import { StaffApiError, userSafeError } from '../lib/errors.ts'

export type QueryState<T> = {
  status: 'loading' | 'ready' | 'empty' | 'error'
  data: T | null
  error: string | null
  reload: () => void
}

export function useStaffQuery<T>(resourceKey: string, load: () => Promise<T>, isEmpty: (value: T) => boolean): QueryState<T> {
  const { handleUnauthorized } = useStaffAuth()
  const [status, setStatus] = useState<QueryState<T>['status']>('loading')
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [tick, setTick] = useState(0)
  const loadRef = useRef(load)
  const emptyRef = useRef(isEmpty)

  useEffect(() => {
    loadRef.current = load
    emptyRef.current = isEmpty
  }, [load, isEmpty])

  const reload = useCallback(() => {
    setStatus('loading')
    setError(null)
    setTick((value) => value + 1)
  }, [])

  useEffect(() => {
    let cancelled = false
    void loadRef.current()
      .then((value) => {
        if (cancelled) return
        setData(value)
        setStatus(emptyRef.current(value) ? 'empty' : 'ready')
      })
      .catch((caught: unknown) => {
        if (cancelled) return
        if (caught instanceof StaffApiError && caught.status === 401) {
          handleUnauthorized()
          return
        }
        setData(null)
        setStatus('error')
        setError(userSafeError(caught))
      })
    return () => {
      cancelled = true
    }
  }, [handleUnauthorized, resourceKey, tick])

  return { status, data, error, reload }
}
