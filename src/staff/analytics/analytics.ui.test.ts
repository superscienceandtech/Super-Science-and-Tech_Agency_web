import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { StaffApiError } from '../lib/errors.ts'
import { canReadAnalytics, canReadAnalyticsArea, canReadAnalyticsReport, type AnalyticsArea } from '../lib/permissions.ts'
import type { StaffPermission, StaffSessionView } from '../types.ts'
import {
  analyticsParams,
  downloadAnalyticsCsv,
  fetchAnalyticsDashboard,
  fetchAnalyticsReport,
  fetchCommercialAnalytics,
  fetchCrmAnalytics,
  fetchProjectAnalytics,
  fetchSupportAnalytics,
} from './api.ts'
import { ANALYTICS_TABS } from './outlet.ts'
import { REPORT_KEYS } from './types.ts'
import { analyticsFailure } from './useAnalyticsQuery.ts'

const session = (permissions: StaffPermission[]): StaffSessionView => ({
  id: 's1',
  email: 'staff@example.com',
  displayName: 'Staff',
  status: 'ACTIVE',
  roles: [],
  permissions,
  organizations: [{ id: 'o1', name: 'Org A', slug: 'org-a' }],
})

const CRM_READ: StaffPermission[] = ['crm.leads.read', 'crm.companies.read', 'crm.contacts.read', 'crm.activities.read']
const ROLES: Record<string, StaffPermission[]> = {
  VIEWER: [...CRM_READ, 'support.tickets.read'],
  STAFF: [...CRM_READ, 'support.tickets.read', 'support.tickets.reply', 'analytics.dashboard.read'],
  SALES: [...CRM_READ, 'commercial.accounts.read', 'commercial.proposals.read', 'commercial.contracts.read', 'analytics.dashboard.read', 'analytics.crm.read'],
  MANAGER: [
    ...CRM_READ,
    'support.tickets.read',
    'commercial.proposals.read',
    'commercial.contracts.read',
    'commercial.invoices.read',
    'commercial.payments.read',
    'analytics.dashboard.read',
    'analytics.crm.read',
    'analytics.projects.read',
    'analytics.support.read',
    'analytics.commercial.read',
    'analytics.staff.read',
    'support.sla.manage',
  ],
}

test('analytics navigation and tabs follow the role matrix (hints only; the API re-checks)', () => {
  const areas: AnalyticsArea[] = ['overview', 'crm', 'projects', 'support', 'commercial', 'staff', 'reports']
  const visible = (role: string) => areas.filter((area) => canReadAnalyticsArea(session(ROLES[role]), area))
  assert.equal(canReadAnalytics(session(ROLES.VIEWER)), false)
  assert.deepEqual(visible('VIEWER'), [])
  assert.deepEqual(visible('STAFF'), ['overview', 'reports'])
  assert.deepEqual(visible('SALES'), ['overview', 'crm', 'reports'])
  assert.deepEqual(visible('MANAGER'), areas)
  assert.equal(canReadAnalyticsArea(session(['analytics.crm.read']), 'crm'), false, 'CRM analytics also needs crm.leads.read')
  assert.equal(canReadAnalyticsArea(session(['analytics.commercial.read']), 'commercial'), false)
  assert.equal(canReadAnalytics(session(['portal.analytics.read' as StaffPermission])), false, 'client keys do not work for staff')

  const reports = (role: string) => REPORT_KEYS.filter((key) => canReadAnalyticsReport(session(ROLES[role]), key))
  assert.deepEqual(reports('STAFF'), ['organizations'])
  assert.deepEqual(reports('SALES'), ['organizations', 'crm'])
  assert.deepEqual(reports('MANAGER'), ['organizations', 'crm', 'projects', 'support', 'commercial'])
  assert.deepEqual(
    ANALYTICS_TABS.map((tab) => tab.to),
    [
      '/staff/analytics',
      '/staff/analytics/crm',
      '/staff/analytics/projects',
      '/staff/analytics/support',
      '/staff/analytics/commercial',
      '/staff/analytics/staff',
      '/staff/analytics/reports',
    ],
  )
  assert.equal(canReadAnalyticsArea(session(ROLES.SALES), 'staff'), false, 'staff operations need analytics.staff.read')
  assert.equal(canReadAnalytics(session(['analytics.staff.read'])), true)
})

function recorder(body: unknown = { data: {} }, init: ResponseInit = { status: 200 }) {
  const calls: Array<{ url: string; method: string; credentials: RequestCredentials | undefined; body: unknown }> = []
  const fetchFn = (async (url: string, request?: RequestInit) => {
    calls.push({ url, method: request?.method ?? 'GET', credentials: request?.credentials, body: request?.body })
    return new Response(typeof body === 'string' ? body : JSON.stringify(body), init)
  }) as typeof fetch
  return { calls, fetchFn }
}

test('staff analytics requests use staff routes, GET only, and send only range and organization', async () => {
  const { calls, fetchFn } = recorder({ data: {}, meta: { rowCount: 0, truncated: false } })
  const custom = { range: { preset: 'CUSTOM' as const, from: '2025-03-01', to: '2025-03-31' }, organizationId: 'o1' }
  const preset = { range: { preset: 'LAST_7_DAYS' as const }, organizationId: '' }
  await fetchAnalyticsDashboard(preset, fetchFn)
  await fetchCrmAnalytics(custom, fetchFn)
  await fetchProjectAnalytics({ range: { preset: 'THIS_YEAR' }, organizationId: 'unassigned' }, fetchFn)
  await fetchSupportAnalytics(preset, fetchFn)
  await fetchCommercialAnalytics(preset, fetchFn)
  await fetchAnalyticsReport('support', custom, fetchFn)
  assert.deepEqual(
    calls.map((call) => `${call.method} ${call.url}`),
    [
      'GET /api/v1/staff/analytics/dashboard?preset=LAST_7_DAYS',
      'GET /api/v1/staff/analytics/crm?preset=CUSTOM&from=2025-03-01&to=2025-03-31&organizationId=o1',
      'GET /api/v1/staff/analytics/projects?preset=THIS_YEAR&organizationId=unassigned',
      'GET /api/v1/staff/analytics/support?preset=LAST_7_DAYS',
      'GET /api/v1/staff/analytics/commercial?preset=LAST_7_DAYS',
      'GET /api/v1/staff/analytics/reports/support?preset=CUSTOM&from=2025-03-01&to=2025-03-31&organizationId=o1',
    ],
  )
  assert.ok(calls.every((call) => call.credentials === 'include' && call.body === undefined))
  assert.ok(calls.every((call) => !call.url.includes('/client/')))
  assert.deepEqual(analyticsParams(preset), { preset: 'LAST_7_DAYS', organizationId: undefined })
})

test('CSV download reads the server filename and surfaces refusals as errors', async () => {
  const ok = recorder('"Organization"\r\n', {
    status: 200,
    headers: { 'Content-Type': 'text/csv', 'Content-Disposition': 'attachment; filename="sst-crm-report-2025-03-01-to-2025-03-31.csv"' },
  })
  const file = await downloadAnalyticsCsv('crm', { range: { preset: 'LAST_30_DAYS' }, organizationId: '' }, ok.fetchFn)
  assert.equal(file.filename, 'sst-crm-report-2025-03-01-to-2025-03-31.csv')
  assert.equal(await file.blob.text(), '"Organization"\r\n')
  assert.equal(ok.calls[0].url, '/api/v1/staff/analytics/reports/crm/export.csv?preset=LAST_30_DAYS')
  assert.equal(ok.calls[0].credentials, 'include')

  const denied = recorder({ error: { code: 'FORBIDDEN', message: 'Forbidden' } }, { status: 403 })
  await assert.rejects(
    () => downloadAnalyticsCsv('commercial', { range: { preset: 'LAST_30_DAYS' }, organizationId: '' }, denied.fetchFn),
    (error: unknown) => error instanceof StaffApiError && error.status === 403,
  )
})

test('failures map to permission-denied, invalid-range, and error states', () => {
  assert.equal(analyticsFailure(new StaffApiError(403, 'FORBIDDEN', 'x')).status, 'denied')
  const invalid = analyticsFailure(new StaffApiError(400, 'QUERY_INVALID', 'The range cannot exceed 366 days.'))
  assert.deepEqual(invalid, { status: 'invalid', message: 'The range cannot exceed 366 days.' })
  assert.equal(analyticsFailure(new StaffApiError(500, 'INTERNAL', 'The service is temporarily unavailable.')).status, 'error')
  assert.deepEqual(analyticsFailure(new Error('boom')), { status: 'error', message: 'The request could not be completed.' })
})

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return sourceFiles(path)
    return /\.(ts|tsx)$/.test(name) && !name.endsWith('.test.ts') ? [path] : []
  })
}

test('analytics UI has no polling, sockets, browser storage, HTML injection, or invented figures', () => {
  const files = [
    ...sourceFiles('src/staff/analytics'),
    ...sourceFiles('src/staff/pages/analytics'),
    ...sourceFiles('src/components/analytics'),
    'src/portal/pages/AnalyticsPage.tsx',
    ...sourceFiles('src/portal/analytics'),
    'src/lib/analyticsFormat.ts',
  ]
  assert.ok(files.length >= 15, String(files.length))
  for (const file of files) {
    const source = readFileSync(file, 'utf8')
    assert.doesNotMatch(source, /setInterval|WebSocket|EventSource|localStorage|sessionStorage|dangerouslySetInnerHTML|Math\.random/, file)
    assert.doesNotMatch(source, /forecast\(|projected|benchmark|growth/i, file)
  }
})

test('staff routes, sidebar, and shell register analytics behind the permission helpers', () => {
  const app = readFileSync('src/staff/StaffApp.tsx', 'utf8')
  for (const path of ['"analytics"', '"crm"', '"projects"', '"support"', '"commercial"', '"staff"', '"reports"']) {
    assert.ok(app.includes(`path=${path}`), path)
  }
  const sidebar = readFileSync('src/staff/components/StaffSidebar.tsx', 'utf8')
  assert.match(sidebar, /canReadAnalytics\(session\) \?[\s\S]*?to="\/staff\/analytics"/)
  const shell = readFileSync('src/staff/components/StaffShell.tsx', 'utf8')
  assert.match(shell, /variant="analytics"/)
  assert.match(shell, /startsWith\('\/staff\/analytics\/'\)\) && canReadAnalytics\(session\)/, 'no scope bar for roles without analytics')
})
