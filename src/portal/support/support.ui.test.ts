import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { canCreateSupport, canReadSupport, canReplySupport, visiblePortalLinks } from '../lib/permissions.ts'
import {
  getClientNotificationPreferences,
  listClientNotifications,
  markAllClientNotificationsRead,
  markClientNotificationRead,
  updateClientNotificationPreferences,
} from '../notifications/api.ts'
import type { ClientPermission, ClientSessionView } from '../types.ts'
import {
  changeClientTicketStatus,
  createClientTicket,
  getClientTicket,
  isTicketNumber,
  listClientTicketMessages,
  listClientTickets,
  replyToClientTicket,
} from './api.ts'

const session = (permissions: ClientPermission[]): ClientSessionView => ({
  id: 'u1',
  email: 'client@example.com',
  name: 'Portal User',
  status: 'ACTIVE',
  organizations: [{ id: 'o1', name: 'Org A', slug: 'org-a', status: 'ACTIVE' }],
  activeOrganization: { id: 'o1', name: 'Org A', slug: 'org-a' },
  roles: [],
  permissions,
})

type Call = { url: string; method: string; body: unknown; credentials: RequestCredentials | undefined }

function recorder(payload: unknown = { data: {}, meta: { page: 1, limit: 20, total: 0, unread: 0 } }) {
  const calls: Call[] = []
  const fetchFn = (async (url: string, init?: RequestInit) => {
    calls.push({
      url,
      method: init?.method ?? 'GET',
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
      credentials: init?.credentials,
    })
    return new Response(JSON.stringify(payload), { status: 200 })
  }) as typeof fetch
  return { calls, fetchFn }
}

test('support navigation and actions follow client support permissions', () => {
  const links = [
    { to: '/portal', label: 'Dashboard', end: true },
    { to: '/portal/support', label: 'Support', permission: 'portal.support.read' },
    { to: '/portal/notifications', label: 'Notifications' },
  ] as const
  const viewer = session(['portal.support.read'])
  const member = session(['portal.support.read', 'portal.support.create', 'portal.support.reply'])
  assert.deepEqual(visiblePortalLinks(session([]), links).map((link) => link.to), ['/portal', '/portal/notifications'])
  assert.deepEqual(visiblePortalLinks(viewer, links).map((link) => link.to), ['/portal', '/portal/support', '/portal/notifications'])
  assert.equal(canReadSupport(viewer), true)
  assert.equal(canCreateSupport(viewer), false)
  assert.equal(canReplySupport(viewer), false)
  assert.equal(canCreateSupport(member), true)
  assert.equal(canReplySupport(member), true)
  assert.equal(canReadSupport(session(['support.tickets.read' as ClientPermission])), false, 'staff keys do not work in the portal')
})

test('ticket numbers are validated before any request', () => {
  assert.equal(isTicketNumber('SUP-000001'), true)
  assert.equal(isTicketNumber('SUP-1234567'), true)
  for (const bad of ['SUP-1', 'sup-000001', 'INV-000001', '9c1e6f0a-0000-4000-8000-000000000000', 'SUP-000001/../x', '']) {
    assert.equal(isTicketNumber(bad), false, bad)
  }
})

test('client support requests use ticket numbers, credentials, and only user-typed fields', async () => {
  const { calls, fetchFn } = recorder()
  await listClientTickets(1, undefined, fetchFn)
  await listClientTickets(2, 'OPEN', fetchFn)
  await getClientTicket('SUP-000042', fetchFn)
  await listClientTicketMessages('SUP-000042', 1, fetchFn)
  await createClientTicket({ subject: '  Export broken ', category: 'TECHNICAL', priority: 'HIGH', message: ' Details ' }, fetchFn)
  await replyToClientTicket('SUP-000042', '  Thanks  ', fetchFn)
  await changeClientTicketStatus('SUP-000042', 'CLOSED', fetchFn)

  assert.deepEqual(
    calls.map((call) => `${call.method} ${call.url}`),
    [
      'GET /api/v1/client/support/tickets?limit=20',
      'GET /api/v1/client/support/tickets?page=2&limit=20&status=OPEN',
      'GET /api/v1/client/support/tickets/SUP-000042',
      'GET /api/v1/client/support/tickets/SUP-000042/messages?limit=50',
      'POST /api/v1/client/support/tickets',
      'POST /api/v1/client/support/tickets/SUP-000042/messages',
      'PATCH /api/v1/client/support/tickets/SUP-000042/status',
    ],
  )
  assert.ok(calls.every((call) => call.credentials === 'include'))
  assert.deepEqual(calls[4].body, { subject: 'Export broken', category: 'TECHNICAL', priority: 'HIGH', message: 'Details' })
  assert.deepEqual(calls[5].body, { body: 'Thanks' })
  assert.deepEqual(calls[6].body, { status: 'CLOSED' })
  for (const call of calls) {
    const serialized = JSON.stringify(call.body ?? {})
    assert.doesNotMatch(serialized, /organizationId|senderType|senderId|clientUserId|staff/i)
  }
})

test('client notification requests never name a recipient', async () => {
  const { calls, fetchFn } = recorder({ data: [], meta: { page: 1, limit: 20, total: 0, unread: 0 } })
  await listClientNotifications({}, fetchFn)
  await listClientNotifications({ page: 2, unreadOnly: true, limit: 1 }, fetchFn)
  await markClientNotificationRead('7d9f6a55-2b2c-4f0e-9d3a-1c2b3d4e5f60', fetchFn)
  await markAllClientNotificationsRead(fetchFn)
  await getClientNotificationPreferences(fetchFn)
  await updateClientNotificationPreferences([{ category: 'SUPPORT', inApp: false }], fetchFn)
  assert.deepEqual(
    calls.map((call) => `${call.method} ${call.url}`),
    [
      'GET /api/v1/client/notifications?limit=20',
      'GET /api/v1/client/notifications?page=2&limit=1&unread=true',
      'POST /api/v1/client/notifications/7d9f6a55-2b2c-4f0e-9d3a-1c2b3d4e5f60/read',
      'POST /api/v1/client/notifications/read-all',
      'GET /api/v1/client/notification-preferences',
      'PATCH /api/v1/client/notification-preferences',
    ],
  )
  assert.equal(calls[2].body, undefined)
  assert.equal(calls[3].body, undefined)
  assert.deepEqual(calls[5].body, { preferences: [{ category: 'SUPPORT', inApp: false }] })
  assert.ok(calls.every((call) => !call.url.includes('/staff/')))
})

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return sourceFiles(path)
    return /\.(ts|tsx)$/.test(name) && !name.endsWith('.test.ts') ? [path] : []
  })
}

test('support and notification UI has no polling, sockets, or browser storage', () => {
  const files = [
    ...sourceFiles('src/portal/support'),
    ...sourceFiles('src/portal/notifications'),
    ...sourceFiles('src/portal/pages/support'),
    'src/portal/pages/NotificationsPage.tsx',
    ...sourceFiles('src/staff/support'),
    ...sourceFiles('src/staff/notifications'),
    ...sourceFiles('src/staff/pages/support'),
    'src/staff/pages/NotificationsPage.tsx',
  ]
  assert.ok(files.length >= 14)
  for (const file of files) {
    const source = readFileSync(file, 'utf8')
    assert.doesNotMatch(source, /setInterval|WebSocket|EventSource|localStorage|sessionStorage/, file)
  }
})
