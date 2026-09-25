import { createContext, useContext } from 'react'
import type { ClientSessionView } from '../types.ts'

export type AuthStatus = 'loading' | 'authenticated' | 'unauthenticated' | 'error'

export type ClientAuthContextValue = {
  status: AuthStatus
  session: ClientSessionView | null
  error: string | null
  scopeKey: string
  refresh: () => Promise<void>
  login: (input: { email: string; password: string }) => Promise<'mfa' | 'ok'>
  verifyMfa: (code: string) => Promise<void>
  logout: () => Promise<void>
  switchOrganization: (organizationId: string) => Promise<void>
  handleUnauthorized: () => void
}

export const ClientAuthContext = createContext<ClientAuthContextValue | null>(null)

export function useClientAuth(): ClientAuthContextValue {
  const value = useContext(ClientAuthContext)
  if (!value) throw new Error('useClientAuth must be used inside ClientAuthProvider.')
  return value
}
