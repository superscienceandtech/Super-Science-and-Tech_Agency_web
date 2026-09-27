import { BarTable, KpiCard, KpiGrid, TrendChart } from '../../../components/analytics/AnalyticsCharts.tsx'
import { countEntries, countLabel, formatCount, formatDuration } from '../../../lib/analyticsFormat.ts'
import { categoryLabel, priorityLabel, ticketStatusLabel } from '../../../lib/supportFormat.ts'
import { fetchSupportAnalytics } from '../../analytics/api.ts'
import { AnalyticsStatusView, BreakdownTable, DeniedArea, NoRecordsNote, PeriodSummary, Section } from '../../analytics/components.tsx'
import { useAnalyticsOutlet } from '../../analytics/outlet.ts'
import { SlaPolicyPanel, SlaSection } from '../../analytics/SlaViews.tsx'
import type { SupportOrganizationRow } from '../../analytics/types.ts'
import { useAnalyticsQuery } from '../../analytics/useAnalyticsQuery.ts'
import { useStaffAuth } from '../../auth/StaffAuthContext.ts'
import { canReadAnalyticsArea } from '../../lib/permissions.ts'

export function SupportAnalyticsPage() {
  const { session } = useStaffAuth()
  const { query, queryKey } = useAnalyticsOutlet()
  const allowed = canReadAnalyticsArea(session, 'support')
  const state = useAnalyticsQuery(`support:${queryKey}`, () =>
    allowed ? fetchSupportAnalytics(query) : Promise.reject(new Error('denied')),
  )
  if (!allowed) return <DeniedArea />
  if (state.status !== 'ready' || !state.data) return <AnalyticsStatusView state={state} label="support analytics" />
  const { tickets, series, byOrganization, sla } = state.data
  const { resolution, firstResponse } = tickets.period
  const organizationId = query.organizationId && query.organizationId !== 'unassigned' ? query.organizationId : ''

  return (
    <>
      <PeriodSummary range={state.data.range} scope={state.data.scope} />
      <NoRecordsNote show={tickets.current.total === 0} />
      <Section
        title="Tickets"
        note="Average resolution is resolved time minus creation time for tickets resolved in the period; first response is the first staff reply minus creation time for client-opened tickets. Both are calendar-time averages, not service-level results (see Service levels below)."
      >
        <KpiGrid label="Support figures">
          <KpiCard label="Open tickets now" value={formatCount(tickets.current.open)} detail="New, open, or pending client" />
          <KpiCard label="Created in period" value={formatCount(tickets.period.created)} />
          <KpiCard label="Resolved in period" value={formatCount(tickets.period.resolved)} />
          <KpiCard label="Closed in period" value={formatCount(tickets.period.closed)} />
          <KpiCard
            label="Average resolution time"
            value={formatDuration(resolution.averageSeconds)}
            detail={resolution.sampleSize === 0 ? 'No tickets resolved in period' : `Across ${countLabel(resolution.sampleSize, 'resolved ticket')}`}
          />
          <KpiCard
            label="Average first response time"
            value={formatDuration(firstResponse.averageSeconds, 'No first responses')}
            detail={
              firstResponse.sampleSize === 0
                ? 'No client ticket received its first staff reply in period'
                : `Across ${countLabel(firstResponse.sampleSize, 'client ticket')} first answered in period (calendar time)`
            }
          />
        </KpiGrid>
        <TrendChart
          title="Tickets created and resolved"
          series={series}
          keys={[
            { key: 'created', label: 'Created' },
            { key: 'resolved', label: 'Resolved' },
          ]}
        />
        <div className="analytics-pair">
          <BarTable
            caption="All tickets by current status"
            rows={countEntries(tickets.current.byStatus, (key) => ticketStatusLabel(key, 'staff'))}
            valueLabel="Tickets"
          />
          <BarTable
            caption="Open tickets by priority"
            rows={countEntries(tickets.current.openByPriority, priorityLabel)}
            valueLabel="Open tickets"
            emptyMessage="No open tickets."
          />
        </div>
        <div className="analytics-pair">
          <BarTable caption="Created in period, by priority" rows={countEntries(tickets.period.byPriority, priorityLabel)} valueLabel="Tickets" />
          <BarTable caption="Created in period, by category" rows={countEntries(tickets.period.byCategory, categoryLabel)} valueLabel="Tickets" />
        </div>
      </Section>
      <SlaSection sla={sla} />
      {organizationId ? <SlaPolicyPanel key={organizationId} organizationId={organizationId} /> : null}
      <Section title="By organization">
        <BreakdownTable<SupportOrganizationRow>
          caption="Support tickets by organization"
          rows={byOrganization}
          rowKey={(row) => row.slug}
          empty="No organizations in this scope."
          columns={[
            { key: 'organization', label: 'Organization', render: (row) => row.organization },
            { key: 'created', label: 'Created in period', numeric: true, render: (row) => formatCount(row.createdInPeriod) },
            { key: 'resolved', label: 'Resolved in period', numeric: true, render: (row) => formatCount(row.resolvedInPeriod) },
            { key: 'open', label: 'Open now', numeric: true, render: (row) => formatCount(row.open) },
            { key: 'pending', label: 'Pending client', numeric: true, render: (row) => formatCount(row.pending) },
            { key: 'average', label: 'Average resolution', render: (row) => formatDuration(row.averageResolutionSeconds) },
          ]}
        />
      </Section>
    </>
  )
}
