import { rangeParams, type CurrencyAmount, type RangeSelection, type RangeView, type Rate } from '../../lib/analyticsFormat.ts'
import { portalRequest, type PortalFetch } from '../api/client.ts'

/** Summary for the active organization only. The server derives the organization from the session. */
export type ClientAnalytics = {
  range: RangeView
  organization: { name: string }
  projects: {
    total: number
    byStatus: Record<string, number>
    milestones: { total: number; byStatus: Record<string, number>; overdue: number; completion: Rate; completedInPeriod: number }
  } | null
  support: { open: number; byStatus: Record<string, number>; createdInPeriod: number; resolvedInPeriod: number } | null
  proposals: { byStatus: Record<string, number>; receivedInPeriod: number } | null
  contracts: { byStatus: Record<string, number>; active: number } | null
  invoices: { byStatus: Record<string, number>; outstanding: CurrencyAmount[]; issuedInPeriod: number } | null
  payments: { receivedInPeriod: CurrencyAmount[] } | null
}

export function fetchClientAnalytics(range: RangeSelection, fetchFn?: PortalFetch) {
  return portalRequest<{ data: ClientAnalytics }>('/api/v1/client/analytics/summary', { query: rangeParams(range), fetchFn }).then(
    (body) => body.data,
  )
}
