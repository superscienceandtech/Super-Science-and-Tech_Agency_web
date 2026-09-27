import { NavLink, Outlet, useLocation, useSearchParams } from 'react-router'
import { RangeControls } from '../../../components/analytics/RangeControls.tsx'
import { PageMeta } from '../../../components/seo/PageMeta.tsx'
import { rangeParams, readRange, type RangeSelection } from '../../../lib/analyticsFormat.ts'
import { analyticsParams, type AnalyticsQuery } from '../../analytics/api.ts'
import { ANALYTICS_TABS, type AnalyticsOutlet } from '../../analytics/outlet.ts'
import { useStaffAuth } from '../../auth/StaffAuthContext.ts'
import { EmptyState } from '../../components/EmptyState.tsx'
import { canReadAnalytics, canReadAnalyticsArea } from '../../lib/permissions.ts'
import { useOrganizationScope } from '../../scope/OrganizationScopeContext.ts'

export function AnalyticsLayout() {
  const { session } = useStaffAuth()
  const { pathname } = useLocation()
  const { organizationId } = useOrganizationScope()
  const [params, setParams] = useSearchParams()
  const range = readRange(params)
  const query: AnalyticsQuery = { range, organizationId }
  const queryKey = JSON.stringify(analyticsParams(query))
  const search = params.toString()

  if (!canReadAnalytics(session)) {
    return (
      <section className="staff-page">
        <PageMeta path={pathname} />
        <h1>Analytics</h1>
        <EmptyState title="Not available for your role" message="Your staff role does not include analytics." />
      </section>
    )
  }

  const apply = (next: RangeSelection) => {
    const entries = Object.entries(rangeParams(next)).filter((entry): entry is [string, string] => Boolean(entry[1]))
    setParams(new URLSearchParams(entries))
  }

  return (
    <section className="staff-page analytics-page">
      <PageMeta path={pathname} />
      <p className="staff-kicker">Analytics</p>
      <h1>Analytics</h1>
      <p className="staff-lede">
        Counts and sums are calculated by the database from stored records in the organizations you belong to. Periods are whole
        calendar days in the selected organization&apos;s timezone, or UTC across several organizations. Nothing on these pages is a
        forecast or an estimate.
      </p>
      <nav className="analytics-tabs" aria-label="Analytics sections">
        {ANALYTICS_TABS.filter((tab) => canReadAnalyticsArea(session, tab.area)).map((tab) => (
          <NavLink
            key={tab.to}
            to={{ pathname: tab.to, search: search ? `?${search}` : '' }}
            end={tab.end}
            className={({ isActive }) => (isActive ? 'is-current' : undefined)}
          >
            {tab.label}
          </NavLink>
        ))}
      </nav>
      <RangeControls key={JSON.stringify(rangeParams(range))} value={range} onChange={apply} />
      <Outlet context={{ query, queryKey } satisfies AnalyticsOutlet} />
    </section>
  )
}
