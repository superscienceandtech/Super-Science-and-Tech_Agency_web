import { pageCount } from '../lib/paging.ts'
import type { PageMeta } from '../types.ts'

export function Pager({ meta, onPage, label }: { meta: PageMeta; onPage: (page: number) => void; label: string }) {
  const pages = pageCount(meta)
  const first = meta.total === 0 ? 0 : (meta.page - 1) * meta.limit + 1
  const last = Math.min(meta.page * meta.limit, meta.total)
  return (
    <nav className="staff-pager" aria-label={`${label} pages`}>
      <p aria-live="polite">
        {meta.total === 0 ? 'No records' : `Showing ${first}–${last} of ${meta.total}`} · Page {meta.page} of {pages}
      </p>
      <button className="button button-small" type="button" disabled={meta.page <= 1} onClick={() => onPage(meta.page - 1)}>
        Previous
      </button>
      <button
        className="button button-small"
        type="button"
        disabled={meta.page >= pages}
        onClick={() => onPage(meta.page + 1)}
      >
        Next
      </button>
    </nav>
  )
}
