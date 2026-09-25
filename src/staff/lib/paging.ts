export const STAFF_PAGE_SIZE = 20

export function paginate<T>(items: T[], page: number, limit = STAFF_PAGE_SIZE) {
  const total = items.length
  const pages = Math.max(1, Math.ceil(total / limit) || 1)
  const safePage = Math.min(Math.max(page, 1), pages)
  const start = (safePage - 1) * limit
  return { items: items.slice(start, start + limit), page: safePage, pages, total }
}

export function filterByText<T>(items: T[], query: string, read: (item: T) => string): T[] {
  const needle = query.trim().toLowerCase()
  if (!needle) return items
  return items.filter((item) => read(item).toLowerCase().includes(needle))
}
