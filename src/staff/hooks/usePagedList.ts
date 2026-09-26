import { useState } from 'react'
import { listKey, listQuery, STAFF_PAGE_SIZE } from '../lib/paging.ts'
import type { Paged } from '../types.ts'
import { useStaffQuery } from './useStaffQuery.ts'

/** Server-side paging: the page resets whenever the filters change. */
export function usePagedList<T>(
  name: string,
  filters: Record<string, string | undefined>,
  load: (query: ReturnType<typeof listQuery>) => Promise<Paged<T>>,
) {
  const filterKey = listKey(name, listQuery(filters))
  const [paging, setPaging] = useState({ key: filterKey, page: 1 })
  const page = paging.key === filterKey ? paging.page : 1
  const query = listQuery({ ...filters, page, limit: STAFF_PAGE_SIZE })
  const result = useStaffQuery(listKey(name, query), () => load(query), (value) => value.data.length === 0)
  return {
    ...result,
    page,
    setPage: (next: number) => setPaging({ key: filterKey, page: next }),
  }
}
