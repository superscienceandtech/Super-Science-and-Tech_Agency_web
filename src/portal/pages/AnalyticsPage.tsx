import { useSearchParams } from 'react-router'
import { AmountList, BarTable, KpiCard, KpiGrid } from '../../components/analytics/AnalyticsCharts.tsx'
import { RangeControls } from '../../components/analytics/RangeControls.tsx'
import { PageMeta } from '../../components/seo/PageMeta.tsx'
import {
  countEntries,
  customRangeProblem,
  formatAmounts,
  formatCount,
  formatRate,
  latestCalendarDay,
  rangeLabel,
  rangeParams,
  rateDetail,
  readRange,
  type RangeSelection,
} from '../../lib/analyticsFormat.ts'
import { ticketStatusLabel } from '../../lib/supportFormat.ts'
import { fetchClientAnalytics, type ClientAnalytics } from '../analytics/api.ts'
import { useClientAuth } from '../auth/ClientAuthContext.ts'
import { EmptyState } from '../components/EmptyState.tsx'
import { ErrorState } from '../components/ErrorState.tsx'
import { LoadingState } from '../components/LoadingState.tsx'
import { usePortalQuery } from '../hooks/usePortalQuery.ts'
import { canReadAnalytics } from '../lib/permissions.ts'

function isEmpty(data: ClientAnalytics): boolean {
  return (
    (data.projects?.total ?? 0) +
      (data.support ? data.support.open + data.support.createdInPeriod : 0) +
      (data.proposals ? Object.values(data.proposals.byStatus).reduce((sum, value) => sum + value, 0) : 0) +
      (data.invoices ? Object.values(data.invoices.byStatus).reduce((sum, value) => sum + value, 0) : 0) ===
    0
  )
}

export function AnalyticsPage() {
  const { session } = useClientAuth()
  const allowed = canReadAnalytics(session)
  return (
    <section className="portal-page analytics-page">
      <PageMeta path="/portal/analytics" />
      <p className="portal-kicker">Analytics</p>
      <h1>Analytics</h1>
      <p className="portal-lede">
        A summary of your organization&apos;s projects, support requests, and shared billing documents. Every figure is counted from
        records in this workspace; periods are whole calendar days in your organization&apos;s timezone.
      </p>
      {allowed ? <Summary /> : <EmptyState title="Not available" body="Your portal role does not include analytics." />}
    </section>
  )
}

function Summary() {
  const { scopeKey } = useClientAuth()
  const [params, setParams] = useSearchParams()
  const range = readRange(params)
  const key = JSON.stringify(rangeParams(range))
  const problem = range.preset === 'CUSTOM' ? customRangeProblem(range.from ?? '', range.to ?? '', latestCalendarDay()) : null
  const query = usePortalQuery<ClientAnalytics>(
    `analytics:${key}`,
    () => (problem ? Promise.reject(new Error(problem)) : fetchClientAnalytics(range)),
    () => false,
  )
  const apply = (next: RangeSelection) => {
    const entries = Object.entries(rangeParams(next)).filter((entry): entry is [string, string] => Boolean(entry[1]))
    setParams(new URLSearchParams(entries))
  }

  return (
    <>
      <RangeControls key={`${key}:${scopeKey}`} value={range} onChange={apply} />
      {problem ? (
        <p className="analytics-empty analytics-invalid" role="alert">
          This period cannot be shown. {problem} Choose another period above.
        </p>
      ) : null}
      {!problem && query.status === 'loading' ? <LoadingState label="Loading analytics" /> : null}
      {!problem && query.status === 'error' ? (
        <ErrorState message={query.error ?? 'Analytics could not be loaded.'} onRetry={query.reload} />
      ) : null}
      {!problem && query.status === 'ready' && query.data ? <Figures data={query.data} /> : null}
    </>
  )
}

function Figures({ data }: { data: ClientAnalytics }) {
  return (
    <>
      <p className="analytics-note">
        <strong>{data.organization.name}</strong>, {rangeLabel(data.range)}. Status counts are current; &quot;in period&quot; figures
        use the selected dates.
      </p>
      {isEmpty(data) ? (
        <p className="analytics-empty" role="note">
          Nothing has been recorded for your organization yet. Zero values are real counts.
        </p>
      ) : null}
      {data.projects ? (
        <section className="analytics-section" aria-labelledby="portal-analytics-projects">
          <h2 id="portal-analytics-projects">Projects</h2>
          <KpiGrid label="Project figures">
            <KpiCard label="Projects" value={formatCount(data.projects.total)} detail={`${formatCount(data.projects.byStatus.ACTIVE ?? 0)} active`} />
            <KpiCard
              label="Milestones completed"
              value={formatRate(data.projects.milestones.completion)}
              detail={rateDetail(data.projects.milestones.completion, 'milestones (cancelled excluded)', 'No milestones to complete')}
            />
            <KpiCard label="Completed in period" value={formatCount(data.projects.milestones.completedInPeriod)} />
            <KpiCard label="Overdue milestones" value={formatCount(data.projects.milestones.overdue)} />
          </KpiGrid>
          <BarTable caption="Milestones by status" rows={countEntries(data.projects.milestones.byStatus)} valueLabel="Milestones" />
        </section>
      ) : null}
      {data.support ? (
        <section className="analytics-section" aria-labelledby="portal-analytics-support">
          <h2 id="portal-analytics-support">Support</h2>
          <KpiGrid label="Support figures">
            <KpiCard label="Open requests" value={formatCount(data.support.open)} />
            <KpiCard label="Opened in period" value={formatCount(data.support.createdInPeriod)} />
            <KpiCard label="Resolved in period" value={formatCount(data.support.resolvedInPeriod)} />
          </KpiGrid>
          <BarTable
            caption="Support requests by status"
            rows={countEntries(data.support.byStatus, (status) => ticketStatusLabel(status, 'client'))}
            valueLabel="Requests"
          />
        </section>
      ) : null}
      {data.invoices || data.payments || data.proposals || data.contracts ? (
        <section className="analytics-section" aria-labelledby="portal-analytics-billing">
          <h2 id="portal-analytics-billing">Billing</h2>
          <p className="analytics-note">Amounts are grouped by currency. Only documents shared with you are counted.</p>
          <KpiGrid label="Billing figures">
            {data.invoices ? (
              <>
                <KpiCard label="Outstanding balance" value={<AmountList lines={formatAmounts(data.invoices.outstanding)} />} />
                <KpiCard label="Invoices issued in period" value={formatCount(data.invoices.issuedInPeriod)} />
              </>
            ) : null}
            {data.payments ? (
              <KpiCard
                label="Payments received in period"
                value={<AmountList lines={formatAmounts(data.payments.receivedInPeriod)} />}
                detail="Successful payments by payment date"
              />
            ) : null}
            {data.proposals ? <KpiCard label="Proposals received in period" value={formatCount(data.proposals.receivedInPeriod)} /> : null}
            {data.contracts ? <KpiCard label="Active contracts" value={formatCount(data.contracts.active)} /> : null}
          </KpiGrid>
          {data.invoices ? <BarTable caption="Invoices by status" rows={countEntries(data.invoices.byStatus)} valueLabel="Invoices" /> : null}
        </section>
      ) : null}
    </>
  )
}
