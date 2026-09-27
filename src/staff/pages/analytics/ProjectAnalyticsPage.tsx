import { BarTable, KpiCard, KpiGrid, TrendChart } from '../../../components/analytics/AnalyticsCharts.tsx'
import { countEntries, countLabel, formatCount, formatRate, rateDetail } from '../../../lib/analyticsFormat.ts'
import { fetchProjectAnalytics } from '../../analytics/api.ts'
import { AnalyticsStatusView, BreakdownTable, DeniedArea, NoRecordsNote, PeriodSummary, Section } from '../../analytics/components.tsx'
import { useAnalyticsOutlet } from '../../analytics/outlet.ts'
import type { ProjectOrganizationRow } from '../../analytics/types.ts'
import { useAnalyticsQuery } from '../../analytics/useAnalyticsQuery.ts'
import { useStaffAuth } from '../../auth/StaffAuthContext.ts'
import { canReadAnalyticsArea } from '../../lib/permissions.ts'

export function ProjectAnalyticsPage() {
  const { session } = useStaffAuth()
  const { query, queryKey } = useAnalyticsOutlet()
  const allowed = canReadAnalyticsArea(session, 'projects')
  const state = useAnalyticsQuery(`projects:${queryKey}`, () =>
    allowed ? fetchProjectAnalytics(query) : Promise.reject(new Error('denied')),
  )
  if (!allowed) return <DeniedArea />
  if (state.status !== 'ready' || !state.data) return <AnalyticsStatusView state={state} label="project analytics" />
  const { projects, milestones, series, byOrganization } = state.data

  return (
    <>
      <PeriodSummary range={state.data.range} scope={state.data.scope} />
      <NoRecordsNote show={projects.current.total === 0} />
      <Section title="Projects and milestones" note="Status counts are current. Completion excludes cancelled milestones.">
        <KpiGrid label="Project figures">
          <KpiCard
            label="Active projects"
            value={formatCount(projects.current.byStatus.ACTIVE ?? 0)}
            detail={`${countLabel(projects.current.total, 'project')} in total`}
          />
          <KpiCard label="Projects created in period" value={formatCount(projects.period.created)} />
          <KpiCard
            label="Milestone completion"
            value={formatRate(milestones.current.completion)}
            detail={rateDetail(milestones.current.completion, 'milestones completed', 'No milestones to complete')}
          />
          <KpiCard label="Milestones completed in period" value={formatCount(milestones.period.completed)} />
          <KpiCard label="Overdue milestones" value={formatCount(milestones.current.overdue)} detail="Planned or active, past their due time" />
        </KpiGrid>
        <div className="analytics-pair">
          <BarTable caption="Projects by status" rows={countEntries(projects.current.byStatus)} valueLabel="Projects" />
          <BarTable caption="Milestones by status" rows={countEntries(milestones.current.byStatus)} valueLabel="Milestones" />
        </div>
        <TrendChart
          title="Projects created and milestones completed"
          series={series}
          keys={[
            { key: 'projectsCreated', label: 'Projects created' },
            { key: 'milestonesCompleted', label: 'Milestones completed' },
          ]}
        />
      </Section>
      <Section title="By organization">
        <BreakdownTable<ProjectOrganizationRow>
          caption="Projects by organization"
          rows={byOrganization}
          rowKey={(row) => row.slug}
          empty="No organizations in this scope."
          columns={[
            { key: 'organization', label: 'Organization', render: (row) => row.organization },
            { key: 'total', label: 'Projects', numeric: true, render: (row) => formatCount(row.totalProjects) },
            { key: 'active', label: 'Active', numeric: true, render: (row) => formatCount(row.active) },
            { key: 'onHold', label: 'On hold', numeric: true, render: (row) => formatCount(row.onHold) },
            { key: 'completed', label: 'Completed', numeric: true, render: (row) => formatCount(row.completed) },
            { key: 'milestones', label: 'Milestones', numeric: true, render: (row) => formatCount(row.milestones) },
            { key: 'overdue', label: 'Overdue', numeric: true, render: (row) => formatCount(row.overdueMilestones) },
            {
              key: 'completedInPeriod',
              label: 'Completed in period',
              numeric: true,
              render: (row) => formatCount(row.milestonesCompletedInPeriod),
            },
          ]}
        />
      </Section>
    </>
  )
}
