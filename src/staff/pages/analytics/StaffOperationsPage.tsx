import { formatCount, formatDuration } from '../../../lib/analyticsFormat.ts'
import { fetchStaffOperations } from '../../analytics/api.ts'
import { AnalyticsStatusView, BreakdownTable, DeniedArea, PeriodSummary, Section, type Column } from '../../analytics/components.tsx'
import { useAnalyticsOutlet } from '../../analytics/outlet.ts'
import type { StaffOperationsRow } from '../../analytics/types.ts'
import { useAnalyticsQuery } from '../../analytics/useAnalyticsQuery.ts'
import { useStaffAuth } from '../../auth/StaffAuthContext.ts'
import { canReadAnalyticsArea } from '../../lib/permissions.ts'

const na = 'Not available'

export function StaffOperationsPage() {
  const { session } = useStaffAuth()
  const { query, queryKey } = useAnalyticsOutlet()
  const allowed = canReadAnalyticsArea(session, 'staff')
  const unassigned = query.organizationId === 'unassigned'
  const state = useAnalyticsQuery(`staff:${queryKey}`, () =>
    allowed && !unassigned ? fetchStaffOperations(query) : Promise.reject(new Error('denied')),
  )
  if (!allowed) return <DeniedArea />
  if (unassigned) {
    return (
      <p className="analytics-empty" role="note">
        Staff operations are reported per organization. The unassigned intake has no members; choose an organization or all organizations.
      </p>
    )
  }
  if (state.status !== 'ready' || !state.data) return <AnalyticsStatusView state={state} label="staff operations" />
  const { members, truncated } = state.data
  const showSupport = members.some((row) => row.support)
  const showCrm = members.some((row) => row.crm)

  const columns: Array<Column<StaffOperationsRow>> = [
    { key: 'name', label: 'Staff member', render: (row) => (row.status === 'DISABLED' ? `${row.name} (disabled)` : row.name) },
  ]
  if (showSupport) {
    columns.push(
      { key: 'open', label: 'Open tickets assigned now', numeric: true, render: (row) => (row.support ? formatCount(row.support.openAssigned) : na) },
      { key: 'resolved', label: 'Assigned tickets resolved in period', numeric: true, render: (row) => (row.support ? formatCount(row.support.resolvedInPeriod) : na) },
      {
        key: 'resolution',
        label: 'Average resolution',
        render: (row) => (row.support ? formatDuration(row.support.averageResolutionSeconds, 'None resolved') : na),
      },
      { key: 'replies', label: 'Replies in period', numeric: true, render: (row) => (row.support ? formatCount(row.support.repliesInPeriod) : na) },
      {
        key: 'first',
        label: 'First replies in period',
        numeric: true,
        render: (row) => (row.support ? formatCount(row.support.firstResponsesInPeriod) : na),
      },
      {
        key: 'firstTime',
        label: 'Average first reply time',
        render: (row) => (row.support ? formatDuration(row.support.averageFirstResponseSeconds, 'No first replies') : na),
      },
    )
  }
  if (showCrm) {
    columns.push(
      { key: 'leads', label: 'Open leads owned now', numeric: true, render: (row) => (row.crm ? formatCount(row.crm.openLeadsOwned) : na) },
      { key: 'won', label: 'Owned leads moved to won in period', numeric: true, render: (row) => (row.crm ? formatCount(row.crm.ownedLeadsWonInPeriod) : na) },
      {
        key: 'activities',
        label: 'Activities logged in period',
        numeric: true,
        render: (row) => (row.crm && row.crm.activitiesInPeriod !== null ? formatCount(row.crm.activitiesInPeriod) : na),
      },
    )
  }

  return (
    <>
      <PeriodSummary range={state.data.range} scope={state.data.scope} />
      <Section
        title="Workload by staff member"
        note="Operational counts from stored records of the organizations in scope, listed by name. They describe workload only: people are not scored, ordered by output, or compared, and figures depend on how work is assigned. Times are calendar time. Columns you lack permission for are omitted."
      >
        {truncated ? (
          <p className="analytics-note" role="note">
            Only the first {formatCount(members.length)} staff members are listed. Narrow the scope to one organization.
          </p>
        ) : null}
        {!showSupport && !showCrm && members.length > 0 ? (
          <p className="analytics-note">Your role does not include support tickets or CRM leads, so only names are listed.</p>
        ) : null}
        <BreakdownTable<StaffOperationsRow>
          caption="Staff workload"
          rows={members}
          rowKey={(row) => `${row.name}-${members.indexOf(row)}`}
          empty="No staff members belong to the organizations in this scope."
          columns={columns}
        />
      </Section>
    </>
  )
}
