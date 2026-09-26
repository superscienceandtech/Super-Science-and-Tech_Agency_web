import { useState } from 'react'
import { useClientAuth } from '../auth/ClientAuthContext.ts'
import { usePortalQuery } from '../hooks/usePortalQuery.ts'
import type { ClientPage } from './api.ts'

/** Server-paged list for the active organization; the page resets when the organization changes. */
export function useClientPage<T>(name: string, enabled: boolean, load: (page: number) => Promise<ClientPage<T>>) {
  const { scopeKey } = useClientAuth()
  const [paging, setPaging] = useState({ scope: scopeKey, page: 1 })
  const page = paging.scope === scopeKey ? paging.page : 1
  const query = usePortalQuery<ClientPage<T> | null>(
    `${name}:${scopeKey}:${page}:${enabled ? 'on' : 'off'}`,
    () => (enabled ? load(page) : Promise.resolve(null)),
    (value) => !value || value.data.length === 0,
  )
  return { ...query, page, setPage: (next: number) => setPaging({ scope: scopeKey, page: next }) }
}
