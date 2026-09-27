import { BarTable, KpiCard, KpiGrid, TrendChart } from '../../../components/analytics/AnalyticsCharts.tsx'
import {
  countEntries,
  countLabel,
  formatCount,
  formatDuration,
  formatRate,
  rateDetail,
  statusLabel,
} from '../../../lib/analyticsFormat.ts'
import { fetchCrmAnalytics } from '../../analytics/api.ts'
import { AnalyticsStatusView, BreakdownTable, DeniedArea, NoRecordsNote, PeriodSummary, Section } from '../../analytics/components.tsx'
import { useAnalyticsOutlet } from '../../analytics/outlet.ts'
import type { CrmOrganizationRow, StageHistory, StageStat } from '../../analytics/types.ts'
import { useAnalyticsQuery } from '../../analytics/useAnalyticsQuery.ts'
import { useStaffAuth } from '../../auth/StaffAuthContext.ts'
import { canReadAnalyticsArea } from '../../lib/permissions.ts'

const SOURCE_LABELS: Record<string, string> = { website: 'Website', email: 'Email', referral: 'Referral', other: 'Other' }

const dateFormat = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' })

function StageHistorySection({ history }: { history: StageHistory }) {
  if (!history.trackingSince) {
    return (
      <Section title="Stage history">
        <p className="analytics-empty" role="note">
          No lead status changes have been recorded yet, so stage movement and time in stage cannot be shown. History is recorded from
          now on; earlier changes were never stored and are not estimated.
        </p>
      </Section>
    )
  }
  const since = dateFormat.format(new Date(history.trackingSince))
  return (
    <Section
      title="Stage history"
      note={
        <>
          Counted from recorded status changes, first recorded {since} UTC. {countLabel(history.untrackedLeads, 'lead')} in this scope{' '}
          {history.untrackedLeads === 1 ? 'has' : 'have'} no recorded history (created before tracking began and unchanged since) and{' '}
          {history.untrackedLeads === 1 ? 'is' : 'are'} not included. Nothing is estimated.
        </>
      }
    >
      <KpiGrid label="Stage history figures">
        <KpiCard label="Recorded status changes in period" value={formatCount(history.recordedChangesInPeriod)} detail="Including new leads entering their first stage" />
      </KpiGrid>
      <BreakdownTable<StageStat>
        caption="Stage movement in period"
        rows={history.stages}
        rowKey={(row) => row.stage}
        empty="No stages."
        columns={[
          { key: 'stage', label: 'Stage', render: (row) => statusLabel(row.stage) },
          { key: 'entered', label: 'Entered', numeric: true, render: (row) => formatCount(row.entered) },
          { key: 'exited', label: 'Left', numeric: true, render: (row) => formatCount(row.exited) },
          { key: 'moved', label: 'Entered in period, moved on since', numeric: true, render: (row) => formatCount(row.cohort.movedOn) },
          { key: 'still', label: 'Entered in period, still there', numeric: true, render: (row) => formatCount(row.cohort.stillInStage) },
        ]}
      />
      <BreakdownTable<StageStat>
        caption="Time in stage"
        rows={history.stages}
        rowKey={(row) => row.stage}
        empty="No stages."
        columns={[
          { key: 'stage', label: 'Stage', render: (row) => statusLabel(row.stage) },
          { key: 'completed', label: 'Stays ended in period', numeric: true, render: (row) => formatCount(row.completedStays.count) },
          { key: 'average', label: 'Average stay', render: (row) => formatDuration(row.completedStays.averageSeconds, 'No ended stays') },
          { key: 'median', label: 'Median stay', render: (row) => formatDuration(row.completedStays.medianSeconds, 'No ended stays') },
          { key: 'current', label: 'In stage now', numeric: true, render: (row) => (row.currentStays ? formatCount(row.currentStays.count) : 'Final stage') },
          {
            key: 'elapsed',
            label: 'Average time so far (not final)',
            render: (row) => (row.currentStays ? formatDuration(row.currentStays.averageElapsedSeconds, 'None in stage') : 'Final stage'),
          },
        ]}
      />
      <div className="analytics-pair">
        <BarTable
          caption="Recorded transitions in period"
          rows={history.transitions.map((row) => ({
            key: `${row.from}-${row.to}`,
            label: `${statusLabel(row.from)} to ${statusLabel(row.to)}`,
            value: row.count,
          }))}
          valueLabel="Changes"
          emptyMessage="No stage changes in this period."
        />
        {history.conversions.length === 0 ? (
          <p className="analytics-note">No lead that entered a stage in this period has moved on yet.</p>
        ) : (
          <div className="staff-table-wrap" role="region" aria-label="Stage conversion" tabIndex={0}>
            <table className="staff-table analytics-breakdown">
              <caption>Next stage, for leads that entered a stage in period</caption>
              <thead>
                <tr>
                  <th scope="col">From</th>
                  <th scope="col">To</th>
                  <th scope="col" className="analytics-num">
                    Conversion
                  </th>
                </tr>
              </thead>
              <tbody>
                {history.conversions.map((row) => (
                  <tr key={`${row.from}-${row.to}`}>
                    <th scope="row">{statusLabel(row.from)}</th>
                    <td>{statusLabel(row.to)}</td>
                    <td className="analytics-num">
                      {formatRate(row.rate)}{' '}
                      <span className="analytics-muted">({rateDetail(row.rate, 'entries', 'No entries')})</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </Section>
  )
}

export function CrmAnalyticsPage() {
  const { session } = useStaffAuth()
  const { query, queryKey } = useAnalyticsOutlet()
  const allowed = canReadAnalyticsArea(session, 'crm')
  const state = useAnalyticsQuery(`crm:${queryKey}`, () => (allowed ? fetchCrmAnalytics(query) : Promise.reject(new Error('denied'))))
  if (!allowed) return <DeniedArea />
  if (state.status !== 'ready' || !state.data) return <AnalyticsStatusView state={state} label="CRM analytics" />
  const { leads, companies, contacts, activities, series, byOrganization } = state.data

  return (
    <>
      <PeriodSummary range={state.data.range} scope={state.data.scope} />
      <NoRecordsNote show={leads.current.total === 0 && leads.period.created === 0} />
      <Section title="Leads">
        <KpiGrid label="Lead figures">
          <KpiCard label="Open leads now" value={formatCount(leads.current.open)} detail={`${countLabel(leads.current.total, 'lead')} in total`} />
          <KpiCard label="Leads created in period" value={formatCount(leads.period.created)} />
          <KpiCard
            label="Win rate (created in period)"
            value={formatRate(leads.period.winRate)}
            detail={rateDetail(leads.period.winRate, 'won or lost leads won', 'None of these leads is won or lost yet')}
          />
          <KpiCard
            label="Created in period, now won / lost"
            value={`${formatCount(leads.period.won)} / ${formatCount(leads.period.lost)}`}
          />
        </KpiGrid>
        <TrendChart title="Leads created" series={series} keys={[{ key: 'leadsCreated', label: 'Leads created' }]} />
      </Section>
      <StageHistorySection history={state.data.stageHistory} />
      <Section title="Leads by current status" note="Where leads are now. For movement between stages, see Stage history above.">
        <div className="analytics-pair">
          <BarTable caption="Leads created in period, by current status" rows={countEntries(leads.period.byStatus)} valueLabel="Leads" />
          <BarTable caption="All leads by current status" rows={countEntries(leads.current.byStatus)} valueLabel="Leads" />
        </div>
        <BarTable
          caption="Leads created in period, by source"
          rows={countEntries(leads.period.bySource, (key) => SOURCE_LABELS[key] ?? key)}
          valueLabel="Leads"
        />
      </Section>
      {companies || contacts || activities ? (
        <Section title="Companies, contacts, and activities">
          <KpiGrid label="CRM record figures">
            {companies ? (
              <KpiCard label="Companies" value={formatCount(companies.total)} detail={`${formatCount(companies.createdInPeriod)} added in period`} />
            ) : null}
            {contacts ? (
              <KpiCard label="Contacts" value={formatCount(contacts.total)} detail={`${formatCount(contacts.createdInPeriod)} added in period`} />
            ) : null}
            {activities ? <KpiCard label="Activities logged in period" value={formatCount(activities.period.total)} /> : null}
          </KpiGrid>
          {activities ? <BarTable caption="Activities logged in period, by type" rows={countEntries(activities.period.byType)} valueLabel="Activities" /> : null}
        </Section>
      ) : null}
      <Section title="By organization">
        <BreakdownTable<CrmOrganizationRow>
          caption="Leads by organization"
          rows={byOrganization}
          rowKey={(row) => row.slug ?? 'unassigned'}
          empty="No organizations in this scope."
          columns={[
            { key: 'organization', label: 'Organization', render: (row) => row.organization },
            { key: 'total', label: 'Total leads', numeric: true, render: (row) => formatCount(row.totalLeads) },
            { key: 'open', label: 'Open', numeric: true, render: (row) => formatCount(row.openLeads) },
            { key: 'created', label: 'Created in period', numeric: true, render: (row) => formatCount(row.createdInPeriod) },
            { key: 'won', label: 'Of those, won', numeric: true, render: (row) => formatCount(row.wonOfCreated) },
            { key: 'lost', label: 'Of those, lost', numeric: true, render: (row) => formatCount(row.lostOfCreated) },
          ]}
        />
      </Section>
    </>
  )
}
