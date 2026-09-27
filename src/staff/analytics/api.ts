import { rangeParams, type RangeSelection } from '../../lib/analyticsFormat.ts'
import { apiUrl, staffRequest, type StaffFetch } from '../api/client.ts'
import { errorFromResponse } from '../lib/errors.ts'
import type {
  CommercialData,
  CrmData,
  DashboardData,
  ProjectData,
  ReportKey,
  ReportResponse,
  ReportRun,
  SavedReport,
  ScheduleFrequency,
  SlaPolicyData,
  StaffOperationsData,
  SupportData,
  WorkingInterval,
} from './types.ts'

const BASE = '/api/v1/staff/analytics'

/** The organization is a view filter; the server rejects any id outside the caller's memberships. */
export type AnalyticsQuery = { range: RangeSelection; organizationId: string }

export type ExportFormat = 'csv' | 'pdf'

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
export const fetchStaffOperations = (query: AnalyticsQuery, fetchFn?: StaffFetch) =>
  get<StaffOperationsData>('staff', query, fetchFn)

export function fetchAnalyticsReport(key: ReportKey, query: AnalyticsQuery, fetchFn?: StaffFetch) {
  return staffRequest<ReportResponse>(`${BASE}/reports/${key}`, { query: analyticsParams(query), fetchFn })
}

const ACCEPT: Record<ExportFormat, string> = { csv: 'text/csv', pdf: 'application/pdf' }

/** Downloads through fetch so a 400/403/404 is shown as a message instead of a broken file. */
async function download(url: string, format: ExportFormat, fallbackName: string, fetchFn: StaffFetch) {
  const response = await fetchFn(url, { method: 'GET', credentials: 'include', headers: { Accept: ACCEPT[format] } })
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
  const filename = /filename="([\w.-]+)"/.exec(disposition)?.[1] ?? fallbackName
  return { blob: await response.blob(), filename }
}

export function downloadAnalyticsReport(key: ReportKey, query: AnalyticsQuery, format: ExportFormat, fetchFn: StaffFetch = fetch) {
  return download(apiUrl(`${BASE}/reports/${key}/export.${format}`, analyticsParams(query)), format, `sst-${key}-report.${format}`, fetchFn)
}

export function downloadAnalyticsCsv(key: ReportKey, query: AnalyticsQuery, fetchFn: StaffFetch = fetch) {
  return downloadAnalyticsReport(key, query, 'csv', fetchFn)
}

export function downloadReportRun(runId: string, format: ExportFormat, fetchFn: StaffFetch = fetch) {
  return download(apiUrl(`${BASE}/report-runs/${encodeURIComponent(runId)}/export.${format}`), format, `sst-report.${format}`, fetchFn)
}

export type SavedReportInput = {
  name: string
  reportKey: ReportKey
  preset: RangeSelection['preset']
  from?: string
  to?: string
  organizationId?: string
}

export const listSavedReports = (fetchFn?: StaffFetch) =>
  staffRequest<{ data: SavedReport[] }>(`${BASE}/saved-reports`, { fetchFn }).then((body) => body.data)

export const createSavedReport = (input: SavedReportInput, fetchFn?: StaffFetch) =>
  staffRequest<{ data: SavedReport }>(`${BASE}/saved-reports`, { method: 'POST', body: input, fetchFn }).then((body) => body.data)

export const deleteSavedReport = (id: string, fetchFn?: StaffFetch) =>
  staffRequest<void>(`${BASE}/saved-reports/${encodeURIComponent(id)}`, { method: 'DELETE', fetchFn })

export const saveReportSchedule = (id: string, input: { frequency: ScheduleFrequency; enabled: boolean }, fetchFn?: StaffFetch) =>
  staffRequest<{ data: SavedReport }>(`${BASE}/saved-reports/${encodeURIComponent(id)}/schedule`, {
    method: 'PUT',
    body: input,
    fetchFn,
  }).then((body) => body.data)

export const deleteReportSchedule = (id: string, fetchFn?: StaffFetch) =>
  staffRequest<void>(`${BASE}/saved-reports/${encodeURIComponent(id)}/schedule`, { method: 'DELETE', fetchFn })

export const listReportRuns = (id: string, fetchFn?: StaffFetch) =>
  staffRequest<{ data: ReportRun[] }>(`${BASE}/saved-reports/${encodeURIComponent(id)}/runs`, { fetchFn }).then((body) => body.data)

export const fetchSlaPolicy = (organizationId: string, fetchFn?: StaffFetch) =>
  staffRequest<{ data: SlaPolicyData }>('/api/v1/staff/support/sla-policy', { query: { organizationId }, fetchFn }).then(
    (body) => body.data,
  )

export type SlaPolicyInput = {
  organizationId: string
  enabled: boolean
  timezone: string
  workingHours: WorkingInterval[]
  holidays: string[]
  firstResponseMinutes: number
  resolutionMinutes: number
}

export const saveSlaPolicy = (input: SlaPolicyInput, fetchFn?: StaffFetch) =>
  staffRequest<{ data: SlaPolicyData }>('/api/v1/staff/support/sla-policy', { method: 'PUT', body: input, fetchFn }).then(
    (body) => body.data,
  )
