import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { fetchStaffSession, loginStaff, logoutStaff } from '../api/resources.ts'
import { StaffApiError, userSafeError } from '../lib/errors.ts'
import type { StaffSessionView } from '../types.ts'
import { StaffAuthContext, type AuthStatus } from './StaffAuthContext.ts'

type StaffAuthProviderProps = {
  children: ReactNode
  initialSession?: StaffSessionView | null
  skipBootstrap?: boolean
}

export function StaffAuthProvider({ children, initialSession, skipBootstrap = false }: StaffAuthProviderProps) {
  const [status, setStatus] = useState<AuthStatus>(
    skipBootstrap ? (initialSession ? 'authenticated' : 'unauthenticated') : 'loading',
  )
  const [session, setSession] = useState<StaffSessionView | null>(initialSession ?? null)
  const [error, setError] = useState<string | null>(null)

  const applySession = useCallback((next: StaffSessionView | null) => {
    setSession(next)
    setStatus(next ? 'authenticated' : 'unauthenticated')
    setError(null)
  }, [])

  const handleUnauthorized = useCallback(() => {
    applySession(null)
  }, [applySession])

  const refresh = useCallback(async () => {
    try {
      applySession(await fetchStaffSession())
    } catch (caught) {
      if (caught instanceof StaffApiError && caught.status === 401) {
        applySession(null)
        return
      }
      setStatus('error')
      setError(userSafeError(caught))
    }
  }, [applySession])

  useEffect(() => {
    if (skipBootstrap) return
    void refresh()
  }, [refresh, skipBootstrap])

  const login = useCallback(
    async (input: { email: string; password: string }) => {
      await loginStaff(input)
      await refresh()
    },
    [refresh],
  )

  const logout = useCallback(async () => {
    try {
      await logoutStaff()
    } finally {
      applySession(null)
    }
  }, [applySession])

  const value = useMemo(
    () => ({ status, session, error, login, logout, refresh, handleUnauthorized }),
    [status, session, error, login, logout, refresh, handleUnauthorized],
  )

  return <StaffAuthContext.Provider value={value}>{children}</StaffAuthContext.Provider>
}
