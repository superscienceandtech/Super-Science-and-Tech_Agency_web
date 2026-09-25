import { createContext, useContext } from 'react'
import type { StaffSessionView } from '../types.ts'

export type AuthStatus = 'loading' | 'authenticated' | 'unauthenticated' | 'error'

export type StaffAuthContextValue = {
  status: AuthStatus
  session: StaffSessionView | null
  error: string | null
  login: (input: { email: string; password: string }) => Promise<void>
  logout: () => Promise<void>
  refresh: () => Promise<void>
  handleUnauthorized: () => void
}

export const StaffAuthContext = createContext<StaffAuthContextValue | null>(null)

export function useStaffAuth(): StaffAuthContextValue {
  const value = useContext(StaffAuthContext)
  if (!value) throw new Error('Staff auth is unavailable.')
  return value
}
