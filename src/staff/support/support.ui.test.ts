import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  canAssignSupport,
  canCreateSupport,
  canReadSupport,
  canReplySupport,
  canUpdateSupport,
} from '../lib/permissions.ts'
import {
  listStaffNotifications,
  markAllStaffNotificationsRead,
  markStaffNotificationRead,
  updateStaffNotificationPreferences,
} from '../notifications/api.ts'
import type { StaffPermission, StaffSessionView } from '../types.ts'
import {
  assignStaffTicket,
  createStaffTicket,
  listStaffTicketMessages,
  listStaffTickets,
  listTicketAssignees,
  replyToStaffTicket,
  setStaffTicketCategory,
  setStaffTicketPriority,
  setStaffTicketStatus,
} from './api.ts'

const session = (permissions: StaffPermission[]): StaffSessionView => ({
  id: 's1',
  email: 'staff@example.com',
  displayName: 'Staff',
  status: 'ACTIVE',
  roles: [],
  permissions,
  organizations: [{ id: 'o1', name: 'Org A', slug: 'org-a' }],
})

const ID = '7d9f6a55-2b2c-4f0e-9d3a-1c2b3d4e5f60'

function recorder() {
  const calls: Array<{ url: string; method: string; body: unknown; credentials: RequestCredentials | undefined }> = []
  const fetchFn = (async (url: string, init?: RequestInit) => {
    calls.push({
      url,
      method: init?.method ?? 'GET',
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
      credentials: init?.credentials,
    })
    return new Response(JSON.stringify({ data: {}, meta: { page: 1, limit: 20, total: 0, unread: 0 } }), { status: 200 })
  }) as typeof fetch
  return { calls, fetchFn }
}

test('staff support actions are permission-aware and match the role matrix', () => {
  const viewer = session(['support.tickets.read'])
  const agent = session(['support.tickets.read', 'support.tickets.reply'])
  const manager = session([
    'support.tickets.read',
    'support.tickets.create',
    'support.tickets.update',
    'support.tickets.assign',
    'support.tickets.reply',
  ])
  const sales = session(['crm.leads.read', 'commercial.accounts.read'])
  assert.deepEqual(
    [viewer, agent, manager, sales].map((who) => [
      canReadSupport(who),
      canReplySupport(who),
      canUpdateSupport(who),
      canAssignSupport(who),
      canCreateSupport(who),
    ]),
    [
      [true, false, false, false, false],
      [true, true, false, false, false],
      [true, true, true, true, true],
      [false, false, false, false, false],
    ],
  )
  assert.equal(canReadSupport(session(['portal.support.read' as StaffPermission])), false, 'client keys do not work for staff')
})

test('staff support requests target staff routes with minimal bodies', async () => {
  const { calls, fetchFn } = recorder()
  await listStaffTickets({ q: 'export', status: 'OPEN', assignee: 'me' }, fetchFn)
  await listStaffTicketMessages(ID, 2, fetchFn)
  await replyToStaffTicket(ID, ' On it ', fetchFn)
  await setStaffTicketStatus(ID, 'RESOLVED', fetchFn)
  await setStaffTicketPriority(ID, 'URGENT', fetchFn)
  await setStaffTicketCategory(ID, 'ACCESS', fetchFn)
  await listTicketAssignees(ID, fetchFn)
  await assignStaffTicket(ID, null, fetchFn)
  await createStaffTicket({ subject: ' Heads-up ', category: 'PROJECT', priority: 'NORMAL', message: ' Tonight ' }, fetchFn)
  await createStaffTicket({ organizationId: 'o1', subject: 'x', category: 'GENERAL', priority: 'LOW', message: 'y' }, fetchFn)

  assert.deepEqual(
    calls.map((call) => `${call.method} ${call.url}`),
    [
      'GET /api/v1/staff/support/tickets?q=export&status=OPEN&assignee=me',
      `GET /api/v1/staff/support/tickets/${ID}/messages?page=2&limit=50`,
      `POST /api/v1/staff/support/tickets/${ID}/messages`,
      `PATCH /api/v1/staff/support/tickets/${ID}/status`,
      `PATCH /api/v1/staff/support/tickets/${ID}/priority`,
      `PATCH /api/v1/staff/support/tickets/${ID}/category`,
      `GET /api/v1/staff/support/tickets/${ID}/assignees`,
      `PATCH /api/v1/staff/support/tickets/${ID}/assignment`,
      'POST /api/v1/staff/support/tickets',
      'POST /api/v1/staff/support/tickets',
    ],
  )
  assert.ok(calls.every((call) => call.credentials === 'include'))
  assert.deepEqual(calls[2].body, { body: 'On it' })
  assert.deepEqual(calls[7].body, { assigneeId: null })
  assert.deepEqual(calls[8].body, { subject: 'Heads-up', category: 'PROJECT', priority: 'NORMAL', message: 'Tonight' })
  assert.deepEqual(calls[9].body, { organizationId: 'o1', subject: 'x', category: 'GENERAL', priority: 'LOW', message: 'y' })
  for (const call of calls) assert.doesNotMatch(JSON.stringify(call.body ?? {}), /senderType|senderId|staffUserId/)
})

test('staff notification requests use staff routes only and never name a recipient', async () => {
  const { calls, fetchFn } = recorder()
  await listStaffNotifications({ unreadOnly: true, limit: 1 }, fetchFn)
  await markStaffNotificationRead(ID, fetchFn)
  await markAllStaffNotificationsRead(fetchFn)
  await updateStaffNotificationPreferences([{ category: 'SUPPORT', inApp: true }], fetchFn)
  assert.deepEqual(
    calls.map((call) => `${call.method} ${call.url}`),
    [
      'GET /api/v1/staff/notifications?limit=1&unread=true',
      `POST /api/v1/staff/notifications/${ID}/read`,
      'POST /api/v1/staff/notifications/read-all',
      'PATCH /api/v1/staff/notification-preferences',
    ],
  )
  assert.equal(calls[1].body, undefined)
  assert.ok(calls.every((call) => !call.url.includes('/client/')))
})
