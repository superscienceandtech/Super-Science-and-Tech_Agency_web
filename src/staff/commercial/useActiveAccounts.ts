import { useStaffQuery } from '../hooks/useStaffQuery.ts'
import { listKey, listQuery } from '../lib/paging.ts'
import { fetchAccounts } from './api.ts'

/** Active accounts the server returns for this session; the API re-checks the account on save. */
export function useActiveAccounts(organizationId: string | undefined) {
  const query = listQuery({ status: 'ACTIVE', limit: 100, organizationId })
  return useStaffQuery(listKey('commercial-account-options', query), () => fetchAccounts(query), () => false)
}
