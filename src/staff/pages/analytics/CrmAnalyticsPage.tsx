import { BarTable, KpiCard, KpiGrid, TrendChart } from '../../../components/analytics/AnalyticsCharts.tsx'
import { countEntries, countLabel, formatCount, formatRate, rateDetail } from '../../../lib/analyticsFormat.ts'
import { fetchCrmAnalytics } from '../../analytics/api.ts'
import { AnalyticsStatusView, BreakdownTable, DeniedArea, NoRecordsNote, PeriodSummary, Section } from '../../analytics/components.tsx'
import { useAnalyticsOutlet } from '../../analytics/outlet.ts'
import type { CrmOrganizationRow } from '../../analytics/types.ts'
import { useAnalyticsQuery } from '../../analytics/useAnalyticsQuery.ts'
import { useStaffAuth } from '../../auth/StaffAuthContext.ts'
import { canReadAnalyticsArea } from '../../lib/permissions.ts'

const SOURCE_LABELS: Record<string, string> = { website: 'Website', email: 'Email', referral: 'Referral', other: 'Other' }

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
      <Section
        title="Lead funnel"
        note="Where leads created in this period are now. Stage-to-stage conversion is not shown because lead stage history is not recorded."
      >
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
