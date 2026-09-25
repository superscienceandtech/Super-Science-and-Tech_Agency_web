import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { fetchClientSession, loginClient, logoutClient, selectClientOrganization, verifyClientMfa } from '../api/resources.ts'
import { PortalApiError, userSafeError } from '../lib/errors.ts'
import type { ClientSessionView } from '../types.ts'
import { ClientAuthContext, type AuthStatus } from './ClientAuthContext.ts'

type ClientAuthProviderProps = {
  children: ReactNode
  initialSession?: ClientSessionView | null
  skipBootstrap?: boolean
}

export function ClientAuthProvider({ children, initialSession, skipBootstrap = false }: ClientAuthProviderProps) {
  const [status, setStatus] = useState<AuthStatus>(
    skipBootstrap ? (initialSession ? 'authenticated' : 'unauthenticated') : 'loading',
  )
  const [session, setSession] = useState<ClientSessionView | null>(initialSession ?? null)
  const [error, setError] = useState<string | null>(null)
  const [scopeKey, setScopeKey] = useState(initialSession?.activeOrganization?.id ?? 'none')

  const applySession = useCallback((next: ClientSessionView | null) => {
    setSession(next)
    setScopeKey(next?.activeOrganization?.id ?? 'none')
    setStatus(next ? 'authenticated' : 'unauthenticated')
    setError(null)
  }, [])

  const handleUnauthorized = useCallback(() => {
    applySession(null)
  }, [applySession])

  const refresh = useCallback(async () => {
    try {
      const next = await fetchClientSession()
      applySession(next)
    } catch (caught) {
      if (caught instanceof PortalApiError && caught.status === 401) {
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
      const result = await loginClient(input)
      if ('mfaRequired' in result.data && result.data.mfaRequired) return 'mfa' as const
      await refresh()
      return 'ok' as const
    },
    [refresh],
  )

  const verifyMfa = useCallback(
    async (code: string) => {
      await verifyClientMfa(code)
      await refresh()
    },
    [refresh],
  )

  const logout = useCallback(async () => {
    try {
      await logoutClient()
    } finally {
      applySession(null)
    }
  }, [applySession])

  const switchOrganization = useCallback(
    async (organizationId: string) => {
      await selectClientOrganization(organizationId)
      await refresh()
    },
    [refresh],
  )

  const value = useMemo(
    () => ({
      status,
      session,
      error,
      scopeKey,
      refresh,
      login,
      verifyMfa,
      logout,
      switchOrganization,
      handleUnauthorized,
    }),
    [error, handleUnauthorized, login, logout, refresh, scopeKey, session, status, switchOrganization, verifyMfa],
  )

  return <ClientAuthContext.Provider value={value}>{children}</ClientAuthContext.Provider>
}
