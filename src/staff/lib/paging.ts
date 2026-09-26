import type { PageMeta } from '../types.ts'

export const STAFF_PAGE_SIZE = 20
export const STAFF_SEARCH_MAX = 100

export type ListQuery = Record<string, string | number | undefined>

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export function isUuid(value: string): boolean {
  return UUID.test(value)
}

export function pageCount(meta: PageMeta | undefined): number {
  if (!meta || meta.total <= 0 || meta.limit <= 0) return 1
  return Math.ceil(meta.total / meta.limit)
}

export function normalizeSearch(value: string): string {
  return value.normalize('NFKC').replace(/\s+/g, ' ').trim().slice(0, STAFF_SEARCH_MAX)
}

export function listQuery(input: Record<string, string | number | null | undefined>): ListQuery {
  const query: ListQuery = {}
  for (const [key, value] of Object.entries(input)) {
    if (value === undefined || value === null) continue
    if (typeof value === 'string') {
      const trimmed = key === 'q' ? normalizeSearch(value) : value.trim()
      if (trimmed) query[key] = trimmed
      continue
    }
    query[key] = value
  }
  if (query.page === 1) delete query.page
  return query
}

export function listKey(name: string, query: ListQuery): string {
  const parts = Object.keys(query)
    .sort()
    .map((key) => `${key}=${String(query[key])}`)
  return `${name}?${parts.join('&')}`
}
