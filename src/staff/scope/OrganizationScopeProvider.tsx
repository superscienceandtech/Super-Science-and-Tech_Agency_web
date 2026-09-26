import { useMemo, useState, type ReactNode } from 'react'
import { useStaffAuth } from '../auth/StaffAuthContext.ts'
import { scopeSelection } from '../lib/scope.ts'
import { OrganizationScopeContext } from './OrganizationScopeContext.ts'

export function OrganizationScopeProvider({ children }: { children: ReactNode }) {
  const { session } = useStaffAuth()
  const [selected, setSelected] = useState('')
  const organizationId = scopeSelection(selected, session?.organizations ?? [])
  const value = useMemo(() => ({ organizationId, setOrganizationId: setSelected }), [organizationId])
  return <OrganizationScopeContext.Provider value={value}>{children}</OrganizationScopeContext.Provider>
}
