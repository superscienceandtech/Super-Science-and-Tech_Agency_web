import { createContext, useContext } from 'react'

export type OrganizationScopeValue = {
  /** '' = every accessible record, 'unassigned' = intake only, otherwise an active membership id. */
  organizationId: string
  setOrganizationId: (value: string) => void
}

export const OrganizationScopeContext = createContext<OrganizationScopeValue>({
  organizationId: '',
  setOrganizationId: () => undefined,
})

export function useOrganizationScope() {
  return useContext(OrganizationScopeContext)
}
