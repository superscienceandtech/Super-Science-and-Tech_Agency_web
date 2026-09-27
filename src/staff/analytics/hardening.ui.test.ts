import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { StaffApiError } from '../lib/errors.ts'
import {
  createSavedReport,
  deleteReportSchedule,
  deleteSavedReport,
  downloadAnalyticsReport,
  downloadReportRun,
  fetchSlaPolicy,
  fetchStaffOperations,
  listReportRuns,
  listSavedReports,
  saveReportSchedule,
  saveSlaPolicy,
} from './api.ts'
import { runText, savedRangeText, savedScopeText, scheduleText } from './savedReportFormat.ts'
import { initialSlaForm, readSlaForm } from './slaForm.ts'
import type { ReportRun } from './types.ts'

function recorder(body: unknown = { data: {} }, init: ResponseInit = { status: 200 }) {
  const calls: Array<{ url: string; method: string; body: unknown; credentials: RequestCredentials | undefined }> = []
  const fetchFn = (async (url: string, request?: RequestInit) => {
    calls.push({ url, method: request?.method ?? 'GET', body: request?.body, credentials: request?.credentials })
    const payload = init.status === 204 ? null : typeof body === 'string' ? body : JSON.stringify(body)
    return new Response(payload, init)
  }) as typeof fetch
  return { calls, fetchFn }
}

test('new analytics requests use staff routes with cookies; mutations send only structured configuration', async () => {
  const { calls, fetchFn } = recorder({ data: [] })
  await fetchStaffOperations({ range: { preset: 'LAST_7_DAYS' }, organizationId: 'o1' }, fetchFn)
  await listSavedReports(fetchFn)
  await createSavedReport({ name: 'Weekly CRM', reportKey: 'crm', preset: 'LAST_7_DAYS', organizationId: 'o1' }, fetchFn)
  await saveReportSchedule('r1', { frequency: 'WEEKLY', enabled: true }, fetchFn)
  await listReportRuns('r1', fetchFn)
  await fetchSlaPolicy('o1', fetchFn)
  assert.deepEqual(
    calls.map((call) => `${call.method} ${call.url}`),
    [
      'GET /api/v1/staff/analytics/staff?preset=LAST_7_DAYS&organizationId=o1',
      'GET /api/v1/staff/analytics/saved-reports',
      'POST /api/v1/staff/analytics/saved-reports',
      'PUT /api/v1/staff/analytics/saved-reports/r1/schedule',
      'GET /api/v1/staff/analytics/saved-reports/r1/runs',
      'GET /api/v1/staff/support/sla-policy?organizationId=o1',
    ],
  )
  assert.deepEqual(JSON.parse(String(calls[2].body)), { name: 'Weekly CRM', reportKey: 'crm', preset: 'LAST_7_DAYS', organizationId: 'o1' })
  assert.deepEqual(JSON.parse(String(calls[3].body)), { frequency: 'WEEKLY', enabled: true })
  assert.ok(calls.every((call) => call.credentials === 'include' && !call.url.includes('/client/')))

  const empty = recorder('', { status: 204 })
  await deleteSavedReport('r1', empty.fetchFn)
  await deleteReportSchedule('r1', empty.fetchFn)
  assert.deepEqual(
    empty.calls.map((call) => `${call.method} ${call.url}`),
    ['DELETE /api/v1/staff/analytics/saved-reports/r1', 'DELETE /api/v1/staff/analytics/saved-reports/r1/schedule'],
  )

  const policy = recorder({ data: { organization: null, policy: null, canManage: true } })
  await saveSlaPolicy(
    {
      organizationId: 'o1',
      enabled: true,
      timezone: 'UTC',
      workingHours: [{ day: 1, start: '09:00', end: '17:00' }],
      holidays: [],
      firstResponseMinutes: 60,
      resolutionMinutes: 480,
    },
    policy.fetchFn,
  )
  assert.equal(`${policy.calls[0].method} ${policy.calls[0].url}`, 'PUT /api/v1/staff/support/sla-policy')
})

test('PDF and stored-run downloads read the server filename and surface refusals', async () => {
  const ok = recorder('%PDF-1.4', {
    status: 200,
    headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': 'attachment; filename="sst-support-report-2025-03-01-to-2025-03-31.pdf"' },
  })
  const file = await downloadAnalyticsReport('support', { range: { preset: 'LAST_30_DAYS' }, organizationId: '' }, 'pdf', ok.fetchFn)
  assert.equal(file.filename, 'sst-support-report-2025-03-01-to-2025-03-31.pdf')
  assert.equal(ok.calls[0].url, '/api/v1/staff/analytics/reports/support/export.pdf?preset=LAST_30_DAYS')

  const run = recorder('x', { status: 200, headers: { 'Content-Disposition': 'attachment; filename="sst-crm-report-2025-03-01-to-2025-03-31.csv"' } })
  await downloadReportRun('run-1', 'csv', run.fetchFn)
  assert.equal(run.calls[0].url, '/api/v1/staff/analytics/report-runs/run-1/export.csv')

  const hidden = recorder({ error: { code: 'NOT_FOUND', message: 'Report run not found.' } }, { status: 404 })
  await assert.rejects(
    () => downloadReportRun('run-2', 'pdf', hidden.fetchFn),
    (error: unknown) => error instanceof StaffApiError && error.status === 404,
  )
})

test('SLA form defaults to a starting point and gives early feedback matching the server calendar rules', () => {
  const fresh = initialSlaForm(null, 'Asia/Dhaka')
  assert.equal(fresh.timezone, 'Asia/Dhaka', 'a new policy starts from the organization timezone, not the browser')
  assert.equal(fresh.workingHours.length, 5)
  const ok = readSlaForm({ ...fresh, holidays: '2025-12-25\n2025-12-25, 2026-01-01' })
  assert.ok(ok.ok)
  if (ok.ok) {
    assert.deepEqual(ok.value.holidays, ['2025-12-25', '2026-01-01'], 'holidays are de-duplicated and sorted')
    assert.equal(ok.value.firstResponseMinutes, 240)
  }
  const problem = (patch: Partial<typeof fresh>) => {
    const result = readSlaForm({ ...fresh, ...patch })
    return result.ok ? null : result.problem
  }
  assert.match(problem({ timezone: ' ' }) ?? '', /IANA timezone/)
  assert.match(problem({ workingHours: [] }) ?? '', /at least one/)
  assert.match(problem({ workingHours: [{ day: 1, start: '17:00', end: '09:00' }] }) ?? '', /end after it starts/)
  assert.equal(problem({ workingHours: [{ day: 1, start: '00:00', end: '24:00' }] }), null, '24:00 closes a full day')
  assert.match(
    problem({ workingHours: [{ day: 2, start: '09:00', end: '13:00' }, { day: 2, start: '12:00', end: '17:00' }] }) ?? '',
    /overlap/,
  )
  assert.match(problem({ holidays: '2025-02-30' }) ?? '', /not a date/)
  assert.match(problem({ firstResponseMinutes: '0' }) ?? '', /whole minutes/)
  assert.match(problem({ resolutionMinutes: '1.5' }) ?? '', /whole minutes/)
})

test('saved report and run text never claims delivery', () => {
  assert.equal(savedRangeText({ preset: 'LAST_30_DAYS', from: null, to: null }), 'Last 30 days')
  assert.equal(savedRangeText({ preset: 'CUSTOM', from: '2025-03-01', to: '2025-03-31' }), '1 Mar 2025 to 31 Mar 2025')
  assert.equal(savedScopeText({ kind: 'UNASSIGNED', organizationId: null, organization: null }), 'Unassigned intake')
  assert.equal(scheduleText(null), 'Not scheduled')
  assert.equal(scheduleText({ frequency: 'WEEKLY', enabled: false, nextRunAt: '2026-01-05T00:00:00.000Z', lastRunAt: null }), 'Weekly (Mondays), paused')
  const succeeded: ReportRun = {
    id: 'r',
    status: 'SUCCEEDED',
    reason: null,
    scheduledFor: '2026-01-05T00:00:00.000Z',
    generatedAt: '2026-01-05T00:05:00.000Z',
    range: { from: '2025-12-29', to: '2026-01-04', timezone: 'UTC' },
    rowCount: 3,
    truncated: false,
  }
  assert.equal(runText(succeeded), 'Generated for 29 Dec 2025 to 4 Jan 2026 (UTC), 3 rows. Stored for download; not sent anywhere.')
  assert.equal(
    runText({ ...succeeded, status: 'SKIPPED', reason: 'PERMISSION_REVOKED', range: null, rowCount: null, truncated: null }),
    'Skipped: your role no longer includes this report.',
  )
  for (const source of ['src/staff/analytics/savedReportFormat.ts', 'src/staff/analytics/SavedReports.tsx']) {
    assert.doesNotMatch(readFileSync(source, 'utf8'), /\b(emailed to|delivered|sent to)\b/i, source)
  }
})

test('staff and portal apps are lazy route chunks; public pages do not import them', () => {
  const app = readFileSync('src/App.tsx', 'utf8')
  assert.match(app, /lazy\(\(\) => import\('\.\/staff\/StaffApp\.tsx'\)/)
  assert.match(app, /lazy\(\(\) => import\('\.\/portal\/PortalApp\.tsx'\)/)
  assert.doesNotMatch(
    app,
    /^import .*from '\.\/(staff|portal)\/(?!auth\/paths\.ts')/m,
    'only the path predicates are static; staff and portal code is not',
  )
  const staff = readFileSync('src/staff/StaffApp.tsx', 'utf8')
  for (const page of ['AnalyticsLayout', 'AnalyticsDashboardPage', 'StaffOperationsPage', 'AnalyticsReportsPage']) {
    assert.match(staff, new RegExp(`import\\('\\./pages/analytics/${page}\\.tsx'\\)`), page)
  }
  const portal = readFileSync('src/portal/PortalApp.tsx', 'utf8')
  assert.match(portal, /import\('\.\/pages\/AnalyticsPage\.tsx'\)/)
})

test('staff operations copy avoids personnel-evaluation language', () => {
  const source = readFileSync('src/staff/pages/analytics/StaffOperationsPage.tsx', 'utf8')
  assert.doesNotMatch(source, /\b(best|worst|top performer|leaderboard|productivity|performance score|rank(ed|ing)?)\b/i)
})
