import { rangeParams, type RangeSelection } from '../../lib/analyticsFormat.ts'
import { apiUrl, staffRequest, type StaffFetch } from '../api/client.ts'
import { errorFromResponse } from '../lib/errors.ts'
import type { CommercialData, CrmData, DashboardData, ProjectData, ReportKey, ReportResponse, SupportData } from './types.ts'

const BASE = '/api/v1/staff/analytics'

/** The organization is a view filter; the server rejects any id outside the caller's memberships. */
export type AnalyticsQuery = { range: RangeSelection; organizationId: string }

export function analyticsParams(query: AnalyticsQuery): Record<string, string | undefined> {
  return { ...rangeParams(query.range), organizationId: query.organizationId || undefined }
}

const get = <T>(path: string, query: AnalyticsQuery, fetchFn?: StaffFetch) =>
  staffRequest<{ data: T }>(`${BASE}/${path}`, { query: analyticsParams(query), fetchFn }).then((body) => body.data)

export const fetchAnalyticsDashboard = (query: AnalyticsQuery, fetchFn?: StaffFetch) => get<DashboardData>('dashboard', query, fetchFn)
export const fetchCrmAnalytics = (query: AnalyticsQuery, fetchFn?: StaffFetch) => get<CrmData>('crm', query, fetchFn)
export const fetchProjectAnalytics = (query: AnalyticsQuery, fetchFn?: StaffFetch) => get<ProjectData>('projects', query, fetchFn)
export const fetchSupportAnalytics = (query: AnalyticsQuery, fetchFn?: StaffFetch) => get<SupportData>('support', query, fetchFn)
export const fetchCommercialAnalytics = (query: AnalyticsQuery, fetchFn?: StaffFetch) =>
  get<CommercialData>('commercial', query, fetchFn)

export function fetchAnalyticsReport(key: ReportKey, query: AnalyticsQuery, fetchFn?: StaffFetch) {
  return staffRequest<ReportResponse>(`${BASE}/reports/${key}`, { query: analyticsParams(query), fetchFn })
}

/** Downloads the CSV through fetch so a 400/403 is shown as a message instead of a broken file. */
export async function downloadAnalyticsCsv(key: ReportKey, query: AnalyticsQuery, fetchFn: StaffFetch = fetch) {
  const response = await fetchFn(apiUrl(`${BASE}/reports/${key}/export.csv`, analyticsParams(query)), {
    method: 'GET',
    credentials: 'include',
    headers: { Accept: 'text/csv' },
  })
  if (!response.ok) {
    let body: unknown
    try {
      body = await response.json()
    } catch {
      body = undefined
    }
    throw errorFromResponse(response.status, body as Parameters<typeof errorFromResponse>[1])
  }
  const disposition = response.headers.get('content-disposition') ?? ''
  const filename = /filename="([\w.-]+)"/.exec(disposition)?.[1] ?? `sst-${key}-report.csv`
  return { blob: await response.blob(), filename }
}
