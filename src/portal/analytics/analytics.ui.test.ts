import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { canReadAnalytics, visiblePortalLinks } from '../lib/permissions.ts'
import type { ClientPermission, ClientSessionView } from '../types.ts'
import { fetchClientAnalytics } from './api.ts'

const session = (permissions: ClientPermission[]): ClientSessionView =>
  ({
    user: { name: 'Client', email: 'client@example.com' },
    permissions,
    organizations: [{ name: 'Org A', slug: 'org-a', role: 'CLIENT_VIEWER' }],
    activeOrganization: { name: 'Org A', slug: 'org-a', role: 'CLIENT_VIEWER' },
  }) as unknown as ClientSessionView

test('portal analytics link and page follow portal.analytics.read', () => {
  const links = [
    { to: '/portal', label: 'Dashboard', end: true },
    { to: '/portal/analytics', label: 'Analytics', permission: 'portal.analytics.read' as const },
  ]
  assert.deepEqual(
    visiblePortalLinks(session(['portal.analytics.read']), links).map((link) => link.to),
    ['/portal', '/portal/analytics'],
  )
  assert.deepEqual(
    visiblePortalLinks(session(['portal.projects.read']), links).map((link) => link.to),
    ['/portal'],
  )
  assert.equal(canReadAnalytics(session(['analytics.dashboard.read' as ClientPermission])), false, 'staff keys do not work for clients')
})

test('client analytics request names no organization and targets the client route', async () => {
  const calls: Array<{ url: string; method: string; credentials: RequestCredentials | undefined }> = []
  const fetchFn = (async (url: string, init?: RequestInit) => {
    calls.push({ url, method: init?.method ?? 'GET', credentials: init?.credentials })
    return new Response(JSON.stringify({ data: {} }), { status: 200 })
  }) as typeof fetch
  await fetchClientAnalytics({ preset: 'THIS_MONTH' }, fetchFn)
  await fetchClientAnalytics({ preset: 'CUSTOM', from: '2025-03-01', to: '2025-03-31' }, fetchFn)
  assert.deepEqual(
    calls.map((call) => `${call.method} ${call.url}`),
    [
      'GET /api/v1/client/analytics/summary?preset=THIS_MONTH',
      'GET /api/v1/client/analytics/summary?preset=CUSTOM&from=2025-03-01&to=2025-03-31',
    ],
  )
  assert.ok(calls.every((call) => call.credentials === 'include'))
  assert.ok(calls.every((call) => !/organizationId|staff/.test(call.url)))
})

test('portal analytics page shows no staff-only metrics', () => {
  const page = readFileSync('src/portal/pages/AnalyticsPage.tsx', 'utf8')
  for (const internal of ['pipeline', 'winRate', 'averageSeconds', 'resolution', 'refunded', 'byOrganization', 'lead']) {
    assert.equal(page.includes(internal), false, internal)
  }
  assert.match(page, /problem \? Promise\.reject\(new Error\(problem\)\) : fetchClientAnalytics\(range\)/, 'invalid custom ranges are not requested')
  assert.match(page, /This period cannot be shown\./)
  assert.match(
    readFileSync('src/portal/PortalApp.tsx', 'utf8'),
    /path="analytics"\s+element={\s*<Suspense fallback={<LoadingState label="Loading analytics" \/>}>\s*<AnalyticsPage \/>/,
  )
  assert.match(readFileSync('src/portal/components/PortalSidebar.tsx', 'utf8'), /'\/portal\/analytics'.*'portal\.analytics\.read'/)
})
