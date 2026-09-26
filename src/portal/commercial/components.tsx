import type { ReactNode } from 'react'
import { formatMoney, formatQuantity } from '../../lib/commercialFormat.ts'
import { useClientAuth } from '../auth/ClientAuthContext.ts'
import { EmptyState } from '../components/EmptyState.tsx'
import { hasPermission } from '../lib/permissions.ts'
import type { ClientPermission, PageMeta } from '../types.ts'
import type { ClientLineItem } from './types.ts'

/** Renders children only with an active organization and the permission; otherwise an honest empty state. */
export function CommercialGate({ permission, what, children }: { permission: ClientPermission; what: string; children: ReactNode }) {
  const { session } = useClientAuth()
  if (!session?.activeOrganization) {
    return <EmptyState title="No organization selected" body={`Choose an organization to see its ${what}.`} />
  }
  if (!hasPermission(session, permission)) {
    return <EmptyState title="Not available for your role" body={`Your role in this organization does not include ${what}.`} />
  }
  return <>{children}</>
}

export function ClientPager({ meta, onPage, label }: { meta: PageMeta; onPage: (page: number) => void; label: string }) {
  const pages = Math.max(1, Math.ceil(meta.total / meta.limit))
  if (pages <= 1) return null
  return (
    <nav className="portal-pager" aria-label={`${label} pages`}>
      <p aria-live="polite">
        Page {meta.page} of {pages} · {meta.total} total
      </p>
      <button className="button button-small" type="button" disabled={meta.page <= 1} onClick={() => onPage(meta.page - 1)}>
        Previous
      </button>
      <button className="button button-small" type="button" disabled={meta.page >= pages} onClick={() => onPage(meta.page + 1)}>
        Next
      </button>
    </nav>
  )
}

export function ClientLineItems({ items, currency, caption }: { items: ClientLineItem[]; currency: string; caption: string }) {
  if (items.length === 0) return <p className="portal-meta">No line items.</p>
  return (
    <div className="portal-table-wrap" role="region" aria-label={caption} tabIndex={0}>
      <table className="portal-data-table">
        <caption>{caption}</caption>
        <thead>
          <tr>
            <th scope="col">Description</th>
            <th scope="col" className="is-numeric">Qty</th>
            <th scope="col" className="is-numeric">Unit price</th>
            <th scope="col" className="is-numeric">Discount</th>
            <th scope="col" className="is-numeric">Tax</th>
            <th scope="col" className="is-numeric">Amount</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => (
            <tr key={item.position}>
              <td>{item.description}</td>
              <td className="is-numeric">{formatQuantity(item.quantity)}</td>
              <td className="is-numeric">{formatMoney(item.unitPrice, currency)}</td>
              <td className="is-numeric">{formatMoney(item.discount, currency)}</td>
              <td className="is-numeric">{formatMoney(item.tax, currency)}</td>
              <td className="is-numeric">{formatMoney(item.lineTotal, currency)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export function ClientTotals({
  document,
}: {
  document: { currency: string; subtotal: string; discount: string; tax: string; total: string; amountPaid?: string; amountDue?: string }
}) {
  const rows: Array<[string, string, boolean]> = [
    ['Subtotal', document.subtotal, false],
    ['Discount', document.discount, false],
    ['Tax', document.tax, false],
    ['Total', document.total, true],
  ]
  if (document.amountPaid !== undefined) rows.push(['Paid', document.amountPaid, false])
  if (document.amountDue !== undefined) rows.push(['Balance due', document.amountDue, true])
  return (
    <dl className="portal-facts">
      {rows.map(([label, amount, strong]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{strong ? <strong>{formatMoney(amount, document.currency)}</strong> : formatMoney(amount, document.currency)}</dd>
        </div>
      ))}
    </dl>
  )
}
