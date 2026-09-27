import { AmountList, BarTable, KpiCard, KpiGrid, TrendChart } from '../../../components/analytics/AnalyticsCharts.tsx'
import { countEntries, countLabel, formatAmounts, formatCount, formatRate, rateDetail } from '../../../lib/analyticsFormat.ts'
import { formatMoney } from '../../../lib/commercialFormat.ts'
import { fetchCommercialAnalytics } from '../../analytics/api.ts'
import { AnalyticsStatusView, BreakdownTable, DeniedArea, NoRecordsNote, PeriodSummary, Section } from '../../analytics/components.tsx'
import { useAnalyticsOutlet } from '../../analytics/outlet.ts'
import type { CommercialData, CommercialOrganizationRow } from '../../analytics/types.ts'
import { useAnalyticsQuery } from '../../analytics/useAnalyticsQuery.ts'
import { useStaffAuth } from '../../auth/StaffAuthContext.ts'
import { canReadAnalyticsArea } from '../../lib/permissions.ts'

function isEmpty(data: CommercialData): boolean {
  const total = (counts: Record<string, number> | undefined) => Object.values(counts ?? {}).reduce((sum, value) => sum + value, 0)
  return (
    total(data.proposals?.current.byStatus) +
      total(data.contracts?.current.byStatus) +
      total(data.invoices?.current.byStatus) +
      total(data.payments?.current.byStatus) ===
    0
  )
}

export function CommercialAnalyticsPage() {
  const { session } = useStaffAuth()
  const { query, queryKey } = useAnalyticsOutlet()
  const allowed = canReadAnalyticsArea(session, 'commercial')
  const state = useAnalyticsQuery(`commercial:${queryKey}`, () =>
    allowed ? fetchCommercialAnalytics(query) : Promise.reject(new Error('denied')),
  )
  if (!allowed) return <DeniedArea />
  if (state.status !== 'ready' || !state.data) return <AnalyticsStatusView state={state} label="commercial analytics" />
  const data = state.data
  const { proposals, contracts, invoices, payments, series, byOrganization } = data

  return (
    <>
      <PeriodSummary range={data.range} scope={data.scope} />
      <NoRecordsNote show={isEmpty(data)} />
      <p className="analytics-note">
        Figures follow the commercial records exactly: amounts are summed by the database per currency and never converted.
        Payments count as received only when their record is succeeded; refunded payments are shown separately. No payment is
        processed here.
      </p>
      {invoices || payments ? (
        <Section title="Invoices and payments">
          <KpiGrid label="Invoice and payment figures">
            {invoices ? (
              <>
                <KpiCard
                  label="Invoiced in period"
                  value={<AmountList lines={formatAmounts(invoices.period.invoiced)} />}
                  detail={`${countLabel(invoices.period.issued, 'invoice')} issued; void and cancelled excluded from amounts`}
                />
                <KpiCard label="Outstanding now" value={<AmountList lines={formatAmounts(invoices.current.outstanding)} />} detail="Issued, partially paid, or overdue" />
                <KpiCard label="Overdue now" value={<AmountList lines={formatAmounts(invoices.current.overdue)} />} />
              </>
            ) : null}
            {payments ? (
              <>
                <KpiCard
                  label="Payments received in period"
                  value={<AmountList lines={formatAmounts(payments.period.received)} />}
                  detail="Succeeded payment records by paid date"
                />
                <KpiCard label="Payments refunded in period" value={<AmountList lines={formatAmounts(payments.period.refunded)} />} />
                <KpiCard label="Payment records created in period" value={formatCount(payments.period.recorded)} />
              </>
            ) : null}
          </KpiGrid>
          {series.invoicesIssued ? (
            <TrendChart title="Invoices issued" series={series.invoicesIssued} keys={[{ key: 'invoicesIssued', label: 'Invoices issued' }]} />
          ) : null}
          {series.paymentsReceived ? (
            <TrendChart
              title="Payments received"
              series={series.paymentsReceived}
              keys={[{ key: 'paymentsReceived', label: 'Succeeded payments' }]}
            />
          ) : null}
          <div className="analytics-pair">
            {invoices ? <BarTable caption="Invoices by status" rows={countEntries(invoices.current.byStatus)} valueLabel="Invoices" /> : null}
            {payments ? <BarTable caption="Payment records by status" rows={countEntries(payments.current.byStatus)} valueLabel="Payments" /> : null}
          </div>
        </Section>
      ) : null}
      {proposals || contracts ? (
        <Section title="Proposals and contracts">
          <KpiGrid label="Proposal and contract figures">
            {proposals ? (
              <>
                <KpiCard label="Proposals sent in period" value={formatCount(proposals.period.sent)} />
                <KpiCard
                  label="Acceptance rate (decided in period)"
                  value={formatRate(proposals.period.acceptance)}
                  detail={rateDetail(
                    proposals.period.acceptance,
                    'accepted or rejected proposals accepted',
                    'No proposal accepted or rejected in this period',
                  )}
                />
                <KpiCard label="Accepted value in period" value={<AmountList lines={formatAmounts(proposals.period.acceptedValue)} />} />
              </>
            ) : null}
            {contracts ? (
              <>
                <KpiCard label="Active contracts" value={formatCount(contracts.current.active)} />
                <KpiCard label="Contracts signed in period" value={formatCount(contracts.period.signed)} />
              </>
            ) : null}
          </KpiGrid>
          <div className="analytics-pair">
            {proposals ? <BarTable caption="Proposals by status" rows={countEntries(proposals.current.byStatus)} valueLabel="Proposals" /> : null}
            {contracts ? <BarTable caption="Contracts by status" rows={countEntries(contracts.current.byStatus)} valueLabel="Contracts" /> : null}
          </div>
        </Section>
      ) : null}
      {byOrganization ? (
        <Section title="By organization and currency">
          <BreakdownTable<CommercialOrganizationRow>
            caption="Invoices and payments by organization and currency"
            rows={byOrganization}
            rowKey={(row) => `${row.slug}:${row.currency}`}
            empty="No invoices or payments in this scope."
            columns={[
              { key: 'organization', label: 'Organization', render: (row) => row.organization },
              { key: 'currency', label: 'Currency', render: (row) => row.currency },
              { key: 'issued', label: 'Issued in period', numeric: true, render: (row) => formatCount(row.invoicesIssued) },
              { key: 'invoiced', label: 'Invoiced in period', numeric: true, render: (row) => formatMoney(row.invoiced, row.currency) },
              { key: 'received', label: 'Received in period', numeric: true, render: (row) => formatMoney(row.received, row.currency) },
              { key: 'refunded', label: 'Refunded in period', numeric: true, render: (row) => formatMoney(row.refunded, row.currency) },
              { key: 'outstanding', label: 'Outstanding now', numeric: true, render: (row) => formatMoney(row.outstanding, row.currency) },
              { key: 'overdue', label: 'Overdue now', numeric: true, render: (row) => formatMoney(row.overdue, row.currency) },
            ]}
          />
        </Section>
      ) : null}
    </>
  )
}
