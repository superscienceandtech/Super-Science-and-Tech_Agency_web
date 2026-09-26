import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { PageMeta } from '../../../components/seo/PageMeta.tsx'
import { commercialStatusLabel, currencyTotalsLabel, type CurrencyTotal } from '../../../lib/commercialFormat.ts'
import { useStaffAuth } from '../../auth/StaffAuthContext.ts'
import { ErrorState } from '../../components/ErrorState.tsx'
import { LoadingState } from '../../components/LoadingState.tsx'
import { StatusBadge } from '../../components/StatusBadge.tsx'
import { useStaffQuery } from '../../hooks/useStaffQuery.ts'
import { listKey, listQuery } from '../../lib/paging.ts'
import { canReadCommercial } from '../../lib/permissions.ts'
import { scopeLabel } from '../../lib/scope.ts'
import { useOrganizationScope } from '../../scope/OrganizationScopeContext.ts'
import { fetchCommercialSummary } from '../../commercial/api.ts'
import { commercialOrganizationFilter } from '../../commercial/transitions.ts'
import type { CommercialSummary } from '../../commercial/types.ts'

export function CommercialDashboardPage() {
  const { session } = useStaffAuth()
  const { organizationId } = useOrganizationScope()
  const allowed = canReadCommercial(session)
  const filter = commercialOrganizationFilter(organizationId)
  const query = listQuery({ organizationId: filter })
  const summary = useStaffQuery<CommercialSummary | null>(
    listKey('commercial-summary', query),
    () => (allowed ? fetchCommercialSummary(query) : Promise.resolve(null)),
    () => false,
  )
  const data = summary.data

  return (
    <section className="staff-page">
      <PageMeta path="/staff/commercial" />
      <p className="staff-kicker">Commercial</p>
      <h1>Commercial overview</h1>
      <p className="staff-lede">
        Figures come from stored commercial records in{' '}
        <strong>{filter ? scopeLabel(filter, session?.organizations ?? []) : 'all accessible organizations'}</strong>. Amounts are
        grouped by currency and never converted. Payment records are bookkeeping entries; no payment is processed here.
      </p>
      {!allowed ? <p>This account has no commercial permissions.</p> : null}
      {allowed && summary.status === 'loading' ? <LoadingState label="Loading commercial overview" /> : null}
      {summary.status === 'error' ? (
        <ErrorState message={summary.error ?? 'The commercial overview could not be loaded.'} onRetry={summary.reload} />
      ) : null}
      {data ? (
        <>
          <div className="staff-grid">
            {data.accounts ? (
              <Panel title="Accounts" to="/staff/commercial/accounts" linkLabel="View accounts">
                <p className="staff-metric">{data.accounts.total}</p>
                <p>{data.accounts.active} active</p>
              </Panel>
            ) : null}
            {data.proposals ? (
              <Panel title="Open proposal value" to="/staff/commercial/proposals" linkLabel="View proposals">
                <Amounts totals={data.proposals.openValue} noun={PROPOSAL_NOUN} empty="No sent or viewed proposals." />
              </Panel>
            ) : null}
            {data.invoices ? (
              <Panel title="Outstanding invoices" to="/staff/commercial/invoices" linkLabel="View invoices">
                <Amounts totals={data.invoices.outstanding} noun={INVOICE_NOUN} empty="Nothing outstanding." />
              </Panel>
            ) : null}
            {data.invoices ? (
              <Panel title="Overdue invoices" to="/staff/commercial/invoices" linkLabel="View invoices">
                <Amounts totals={data.invoices.overdue} noun={INVOICE_NOUN} empty="No overdue invoices." />
              </Panel>
            ) : null}
            {data.payments ? (
              <Panel title="Payments recorded as received" to="/staff/commercial/payments" linkLabel="View payments">
                <Amounts totals={data.payments.received} noun={PAYMENT_NOUN} empty="No succeeded payment records." />
              </Panel>
            ) : null}
          </div>
          {data.proposals ? <StatusCounts title="Proposals by status" counts={data.proposals.byStatus} /> : null}
          {data.contracts ? <StatusCounts title="Contracts by status" counts={data.contracts.byStatus} /> : null}
          {data.invoices ? <StatusCounts title="Invoices by status" counts={data.invoices.byStatus} /> : null}
          {data.payments ? <StatusCounts title="Payments by status" counts={data.payments.byStatus} /> : null}
        </>
      ) : null}
    </section>
  )
}

function Panel({ title, to, linkLabel, children }: { title: string; to: string; linkLabel: string; children: ReactNode }) {
  return (
    <article className="staff-panel">
      <h2>{title}</h2>
      {children}
      <p>
        <Link to={to}>{linkLabel}</Link>
      </p>
    </article>
  )
}

const PROPOSAL_NOUN = ['proposal', 'proposals'] as const
const INVOICE_NOUN = ['invoice', 'invoices'] as const
const PAYMENT_NOUN = ['payment record', 'payment records'] as const

function Amounts({ totals, noun, empty }: { totals: CurrencyTotal[]; noun: readonly [string, string]; empty: string }) {
  if (totals.length === 0) return <p>{empty}</p>
  return (
    <ul className="staff-amounts">
      {currencyTotalsLabel(totals, noun).map((label) => (
        <li key={label}>{label}</li>
      ))}
    </ul>
  )
}

function StatusCounts({ title, counts }: { title: string; counts: Record<string, number> }) {
  const id = `commercial-${title.toLowerCase().replace(/\s+/g, '-')}`
  return (
    <section aria-labelledby={id}>
      <h2 id={id}>{title}</h2>
      <ul className="staff-status-list">
        {Object.entries(counts).map(([status, count]) => (
          <li key={status}>
            <StatusBadge label={commercialStatusLabel(status)} /> {count}
          </li>
        ))}
      </ul>
    </section>
  )
}
