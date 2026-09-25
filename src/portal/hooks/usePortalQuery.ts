import { useCallback, useEffect, useRef, useState } from 'react'
import { PortalApiError, userSafeError } from '../lib/errors.ts'
import { useClientAuth } from '../auth/ClientAuthContext.ts'

export type QueryState<T> = {
  status: 'loading' | 'ready' | 'empty' | 'error'
  data: T | null
  error: string | null
  reload: () => void
}

export function usePortalQuery<T>(
  resourceKey: string,
  load: () => Promise<T>,
  isEmpty: (value: T) => boolean,
): QueryState<T> {
  const { scopeKey, handleUnauthorized } = useClientAuth()
  const [status, setStatus] = useState<QueryState<T>['status']>('loading')
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [tick, setTick] = useState(0)

  const reload = useCallback(() => setTick((value) => value + 1), [])
  const loadRef = useRef(load)
  const emptyRef = useRef(isEmpty)

  useEffect(() => {
    loadRef.current = load
    emptyRef.current = isEmpty
  }, [load, isEmpty])

  useEffect(() => {
    let cancelled = false
    setStatus('loading')
    setError(null)
    void loadRef.current()
      .then((value) => {
        if (cancelled) return
        setData(value)
        setStatus(emptyRef.current(value) ? 'empty' : 'ready')
      })
      .catch((caught: unknown) => {
        if (cancelled) return
        if (caught instanceof PortalApiError && caught.status === 401) {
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
  }, [handleUnauthorized, resourceKey, scopeKey, tick])

  return { status, data, error, reload }
}
