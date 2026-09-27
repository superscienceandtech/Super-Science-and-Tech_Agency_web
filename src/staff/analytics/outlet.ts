import { useOutletContext } from 'react-router'
import type { AnalyticsArea } from '../lib/permissions.ts'
import type { AnalyticsQuery } from './api.ts'

export type AnalyticsOutlet = { query: AnalyticsQuery; queryKey: string }

export const ANALYTICS_TABS: ReadonlyArray<{ to: string; label: string; area: AnalyticsArea; end?: boolean }> = [
  { to: '/staff/analytics', label: 'Overview', area: 'overview', end: true },
  { to: '/staff/analytics/crm', label: 'CRM', area: 'crm' },
  { to: '/staff/analytics/projects', label: 'Projects', area: 'projects' },
  { to: '/staff/analytics/support', label: 'Support', area: 'support' },
  { to: '/staff/analytics/commercial', label: 'Commercial', area: 'commercial' },
  { to: '/staff/analytics/staff', label: 'Staff operations', area: 'staff' },
  { to: '/staff/analytics/reports', label: 'Reports', area: 'reports' },
]

export function useAnalyticsOutlet() {
  return useOutletContext<AnalyticsOutlet>()
}
