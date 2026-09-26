import { Link } from 'react-router'
import { PageMeta } from '../../../components/seo/PageMeta.tsx'
import { commercialStatusLabel, currencyTotalsLabel } from '../../../lib/commercialFormat.ts'
import { useClientAuth } from '../../auth/ClientAuthContext.ts'
import { EmptyState } from '../../components/EmptyState.tsx'
import { ErrorState } from '../../components/ErrorState.tsx'
import { LoadingState } from '../../components/LoadingState.tsx'
import { StatusBadge } from '../../components/StatusBadge.tsx'
import { usePortalQuery } from '../../hooks/usePortalQuery.ts'
import { canReadCommercial } from '../../lib/permissions.ts'
import { fetchClientCommercialSummary } from '../../commercial/api.ts'
import { CommercialGate } from '../../commercial/components.tsx'
import { commercialTone } from '../../commercial/tone.ts'
import type { ClientCommercialSummary } from '../../commercial/types.ts'

export function CommercialOverviewPage() {
  return (
    <section className="portal-page">
      <PageMeta path="/portal/commercial" />
      <p className="portal-kicker">Billing</p>
      <h1>Billing overview</h1>
      <p className="portal-lede">
        Proposals, contracts, invoices and payment records shared with your organization. Figures come from recorded documents only,
        grouped by currency. Payments cannot be made from this portal.
      </p>
      <CommercialGate permission="portal.commercial.read" what="billing overview">
        <Overview />
      </CommercialGate>
    </section>
  )
}

function Overview() {
  const { session, scopeKey } = useClientAuth()
  const allowed = canReadCommercial(session)
  const query = usePortalQuery<ClientCommercialSummary | null>(
    `commercial-summary:${scopeKey}`,
    () => (allowed ? fetchClientCommercialSummary() : Promise.resolve(null)),
    () => false,
  )
  if (query.status === 'loading') return <LoadingState label="Loading billing overview" />
  if (query.status === 'error') return <ErrorState message={query.error ?? 'The billing overview could not be loaded.'} onRetry={query.reload} />
  const data = query.data
  if (!data) return null
  const nothingShared =
    data.accounts.length === 0 &&
    sum(data.proposals?.byStatus) === 0 &&
    sum(data.contracts?.byStatus) === 0 &&
    sum(data.invoices?.byStatus) === 0

  return (
    <>
      {nothingShared ? (
        <EmptyState title="Nothing shared yet" body="No billing account or shared commercial document exists for this organization yet." />
      ) : null}
      <div className="portal-grid">
        {data.invoices ? (
          <article className="portal-card">
            <h2>Outstanding balance</h2>
            {data.invoices.outstanding.length === 0 ? (
              <p className="portal-meta">No outstanding invoices.</p>
            ) : (
              <ul className="portal-amounts">
                {currencyTotalsLabel(data.invoices.outstanding, ['invoice', 'invoices']).map((label) => (
                  <li key={label}>{label}</li>
                ))}
              </ul>
            )}
            <p>
              <Link to="/portal/invoices">View invoices</Link>
            </p>
          </article>
        ) : null}
        {data.payments ? (
          <article className="portal-card">
            <h2>Payments recorded</h2>
            {data.payments.received.length === 0 ? (
              <p className="portal-meta">No received payments are recorded.</p>
            ) : (
              <ul className="portal-amounts">
                {currencyTotalsLabel(data.payments.received, ['payment record', 'payment records']).map((label) => (
                  <li key={label}>{label}</li>
                ))}
              </ul>
            )}
            <p>
              <Link to="/portal/payments">View payment records</Link>
            </p>
          </article>
        ) : null}
        {data.proposals ? <StatusCard title="Proposals" to="/portal/proposals" counts={data.proposals.byStatus} /> : null}
        {data.contracts ? <StatusCard title="Contracts" to="/portal/contracts" counts={data.contracts.byStatus} /> : null}
      </div>
      <h2>Billing accounts</h2>
      {data.accounts.length === 0 ? (
        <p className="portal-meta">No active billing account is set up for this organization.</p>
      ) : (
        <ul className="portal-card-list">
          {data.accounts.map((account) => (
            <li key={account.name} className="portal-card">
              <h3>{account.name}</h3>
              <p className="portal-meta">Billing currency {account.currency}</p>
              {account.billingEmail ? <p>{account.billingEmail}</p> : null}
              {account.billingAddress ? <p className="portal-address">{account.billingAddress}</p> : null}
            </li>
          ))}
        </ul>
      )}
    </>
  )
}

function sum(counts: Record<string, number> | undefined): number {
  return counts ? Object.values(counts).reduce((total, value) => total + value, 0) : 0
}

function StatusCard({ title, to, counts }: { title: string; to: string; counts: Record<string, number> }) {
  const entries = Object.entries(counts).filter(([, count]) => count > 0)
  return (
    <article className="portal-card">
      <h2>{title}</h2>
      {entries.length === 0 ? (
        <p className="portal-meta">None shared yet.</p>
      ) : (
        <ul className="portal-status-counts">
          {entries.map(([status, count]) => (
            <li key={status}>
              <StatusBadge label={commercialStatusLabel(status)} tone={commercialTone(status)} /> {count}
            </li>
          ))}
        </ul>
      )}
      <p>
        <Link to={to}>View {title.toLowerCase()}</Link>
      </p>
    </article>
  )
}
