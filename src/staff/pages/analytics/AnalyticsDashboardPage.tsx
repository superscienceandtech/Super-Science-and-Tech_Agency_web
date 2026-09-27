import { Link, useLocation } from 'react-router'
import { AmountList, BarTable, KpiCard, KpiGrid } from '../../../components/analytics/AnalyticsCharts.tsx'
import {
  countEntries,
  countLabel,
  formatAmounts,
  formatCount,
  formatRate,
  rateDetail,
} from '../../../lib/analyticsFormat.ts'
import { priorityLabel } from '../../../lib/supportFormat.ts'
import { fetchAnalyticsDashboard } from '../../analytics/api.ts'
import { AnalyticsStatusView, DeniedArea, NoRecordsNote, PeriodSummary, Section } from '../../analytics/components.tsx'
import { useAnalyticsOutlet } from '../../analytics/outlet.ts'
import type { DashboardData } from '../../analytics/types.ts'
import { useAnalyticsQuery } from '../../analytics/useAnalyticsQuery.ts'
import { useStaffAuth } from '../../auth/StaffAuthContext.ts'
import { canReadAnalyticsArea } from '../../lib/permissions.ts'

function isEmpty(data: DashboardData): boolean {
  const crm = data.crm ? data.crm.totalLeads + data.crm.createdInPeriod : 0
  const projects = data.projects?.total ?? 0
  const support = data.support ? data.support.open + data.support.createdInPeriod + data.support.resolvedInPeriod : 0
  const commercial = data.commercial
    ? (data.commercial.invoices?.issuedInPeriod ?? 0) +
      (data.commercial.invoices?.outstanding.length ?? 0) +
      (data.commercial.proposals?.sentInPeriod ?? 0) +
      (data.commercial.contracts?.active ?? 0) +
      (data.commercial.payments?.receivedInPeriod.length ?? 0)
    : 0
  return crm + projects + support + commercial === 0
}

export function AnalyticsDashboardPage() {
  const { session } = useStaffAuth()
  const { query, queryKey } = useAnalyticsOutlet()
  const { search } = useLocation()
  const allowed = canReadAnalyticsArea(session, 'overview')
  const state = useAnalyticsQuery(`dashboard:${queryKey}`, () =>
    allowed ? fetchAnalyticsDashboard(query) : Promise.reject(new Error('denied')),
  )
  if (!allowed) return <DeniedArea />
  if (state.status !== 'ready' || !state.data) return <AnalyticsStatusView state={state} label="analytics overview" />
  const data = state.data
  const link = (area: Parameters<typeof canReadAnalyticsArea>[1], to: string, label: string) =>
    canReadAnalyticsArea(session, area) ? (
      <p className="analytics-more">
        <Link to={{ pathname: to, search }}>{label}</Link>
      </p>
    ) : null

  return (
    <>
      <PeriodSummary range={data.range} scope={data.scope} />
      <NoRecordsNote show={isEmpty(data)} />
      {data.crm ? (
        <Section title="CRM" note="Open leads are current. The win rate covers leads created in the period that are now won or lost.">
          <KpiGrid label="CRM figures">
            <KpiCard label="Open leads now" value={formatCount(data.crm.openLeads)} detail={`${countLabel(data.crm.totalLeads, 'lead')} in total`} />
            <KpiCard label="Leads created in period" value={formatCount(data.crm.createdInPeriod)} />
            <KpiCard
              label="Win rate (created in period)"
              value={formatRate(data.crm.winRate)}
              detail={rateDetail(data.crm.winRate, 'won or lost leads won', 'None of these leads is won or lost yet')}
            />
          </KpiGrid>
          <BarTable caption="Leads by current status" rows={countEntries(data.crm.pipeline)} valueLabel="Leads" />
          {link('crm', '/staff/analytics/crm', 'Open CRM analytics')}
        </Section>
      ) : null}
      {data.projects ? (
        <Section title="Projects" note="Current figures. Completion excludes cancelled milestones.">
          <KpiGrid label="Project figures">
            <KpiCard label="Active projects" value={formatCount(data.projects.active)} detail={`${countLabel(data.projects.total, 'project')} in total`} />
            <KpiCard
              label="Milestone completion"
              value={formatRate(data.projects.milestoneCompletion)}
              detail={rateDetail(data.projects.milestoneCompletion, 'milestones completed', 'No milestones to complete')}
            />
            <KpiCard label="Overdue milestones" value={formatCount(data.projects.overdueMilestones)} detail="Planned or active, past their due time" />
          </KpiGrid>
          {link('projects', '/staff/analytics/projects', 'Open project analytics')}
        </Section>
      ) : null}
      {data.support ? (
        <Section title="Support">
          <KpiGrid label="Support figures">
            <KpiCard
              label="Open tickets now"
              value={formatCount(data.support.open)}
              detail={`${formatCount(data.support.new)} new, ${formatCount(data.support.pending)} pending client`}
            />
            <KpiCard label="Created in period" value={formatCount(data.support.createdInPeriod)} />
            <KpiCard label="Resolved in period" value={formatCount(data.support.resolvedInPeriod)} />
            <KpiCard label="Closed in period" value={formatCount(data.support.closedInPeriod)} />
          </KpiGrid>
          <BarTable
            caption="Open tickets by priority"
            rows={countEntries(data.support.openByPriority, priorityLabel)}
            valueLabel="Open tickets"
            emptyMessage="No open tickets."
          />
          {link('support', '/staff/analytics/support', 'Open support analytics')}
        </Section>
      ) : null}
      {data.commercial ? (
        <Section title="Commercial" note="Amounts are grouped by currency and never converted or added across currencies.">
          <KpiGrid label="Commercial figures">
            {data.commercial.invoices ? (
              <>
                <KpiCard
                  label="Invoiced in period"
                  value={<AmountList lines={formatAmounts(data.commercial.invoices.invoicedInPeriod)} />}
                  detail={`${countLabel(data.commercial.invoices.issuedInPeriod, 'invoice')} issued (void and cancelled excluded from amounts)`}
                />
                <KpiCard label="Outstanding now" value={<AmountList lines={formatAmounts(data.commercial.invoices.outstanding)} />} />
              </>
            ) : null}
            {data.commercial.payments ? (
              <KpiCard
                label="Payments received in period"
                value={<AmountList lines={formatAmounts(data.commercial.payments.receivedInPeriod)} />}
                detail="Succeeded payment records by paid date"
              />
            ) : null}
            {data.commercial.proposals ? (
              <KpiCard
                label="Proposals sent in period"
                value={formatCount(data.commercial.proposals.sentInPeriod)}
                detail={`${formatCount(data.commercial.proposals.acceptedInPeriod)} accepted in period`}
              />
            ) : null}
            {data.commercial.contracts ? <KpiCard label="Active contracts" value={formatCount(data.commercial.contracts.active)} /> : null}
          </KpiGrid>
          {link('commercial', '/staff/analytics/commercial', 'Open commercial analytics')}
        </Section>
      ) : null}
      {!data.crm && !data.projects && !data.support && !data.commercial ? (
        <p className="analytics-empty" role="note">
          Your role can open analytics, but none of the underlying record types. Ask an administrator if this is unexpected.
        </p>
      ) : null}
      <p className="analytics-note">Sections your role cannot read are not shown.</p>
    </>
  )
}
