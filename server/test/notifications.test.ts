import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { setStaffUserStatus } from '../src/auth/staffUserRepository.ts'
import { setClientUserStatus } from '../src/client/clientUserRepository.ts'
import { withTransaction } from '../src/db/transaction.ts'
import { createNotifications } from '../src/notifications/notificationService.ts'
import { NOTIFICATION_TYPES } from '../src/notifications/types.ts'
import { createTestApp } from './helpers.ts'
import { supportHarness, UUID, type Actor, type Body } from './supportFixtures.ts'

const ctx = await createTestApp()
after(async () => {
  await ctx.pool.end()
})

const { api, createOrg, staff, client, clientTicket, staffTicketId } = supportHarness(ctx)

const alpha = await createOrg('Alpha Robotics', 'alpha-robotics')
const beta = await createOrg('Beta Biotech', 'beta-biotech')

const managerA = await staff('notify-manager-a@example.com', 'MANAGER', [alpha.id])
const agentA = await staff('notify-agent-a@example.com', 'STAFF', [alpha.id])
const salesA = await staff('notify-sales-a@example.com', 'SALES', [alpha.id])
const managerB = await staff('notify-manager-b@example.com', 'MANAGER', [beta.id])

const adminA = await client('notify-admin-a@example.com', 'Ada Alpha', alpha.id, 'CLIENT_ADMIN')
const memberA = await client('notify-member-a@example.com', 'Max Alpha', alpha.id, 'CLIENT_MEMBER')
const viewerA = await client('notify-viewer-a@example.com', 'Val Alpha', alpha.id, 'CLIENT_VIEWER')
const adminB = await client('notify-admin-b@example.com', 'Bo Beta', beta.id, 'CLIENT_ADMIN')

type Item = Body & { id: string; type: string; title: string; body: string; readAt: string | null; ticketNumber: string | null }

async function clientInbox(actor: Actor, query = '') {
  const response = await api(actor.cookie, 'GET', `/client/notifications${query}`)
  assert.equal(response.status, 200, JSON.stringify(response.body))
  return { items: response.body.data as Item[], meta: response.body.meta as { total: number; unread: number } }
}

async function staffInbox(actor: Actor, query = '') {
  const response = await api(actor.cookie, 'GET', `/staff/notifications${query}`)
  assert.equal(response.status, 200, JSON.stringify(response.body))
  return { items: response.body.data as Item[], meta: response.body.meta as { total: number; unread: number } }
}

const forTicket = (items: Item[], ticketNumber: string, type?: string) =>
  items.filter((item) => item.ticketNumber === ticketNumber && (!type || item.type === type))

test('type registry covers exactly the support event types', () => {
  assert.deepEqual(Object.keys(NOTIFICATION_TYPES).sort(), [
    'SUPPORT_TICKET_ASSIGNED',
    'SUPPORT_TICKET_CREATED',
    'SUPPORT_TICKET_REPLY',
    'SUPPORT_TICKET_STATUS_CHANGED',
  ])
  for (const entry of Object.values(NOTIFICATION_TYPES)) assert.equal(entry.category, 'SUPPORT')
})

test('client ticket notifies in-org triage staff only', async () => {
  const ticket = await clientTicket(adminA, { subject: 'Triage routing' })
  assert.equal(forTicket((await staffInbox(managerA)).items, ticket.number, 'SUPPORT_TICKET_CREATED').length, 1)
  assert.equal(forTicket((await staffInbox(agentA)).items, ticket.number).length, 0, 'STAFF role does not triage')
  assert.equal(forTicket((await staffInbox(managerB)).items, ticket.number).length, 0, 'other organization')
  assert.equal((await api(salesA.cookie, 'GET', '/staff/notifications')).status, 200)
  assert.equal(forTicket((await staffInbox(salesA)).items, ticket.number).length, 0, 'no support permission')
  assert.equal(forTicket((await clientInbox(adminA)).items, ticket.number).length, 0, 'actor is not notified')
  const note = forTicket((await staffInbox(managerA)).items, ticket.number)[0]
  assert.equal(note.organizationName, 'Alpha Robotics')
  assert.match(note.title, /SUP-\d{6}/)
  assert.doesNotMatch(note.body, /CSV export/, 'message bodies are not copied into notifications')
})

test('replies, assignment, and status changes notify the right audiences', async () => {
  const ticket = await clientTicket(adminA, { subject: 'Audience rules' })
  const id = await staffTicketId(managerA, ticket.number)
  const base = `/staff/support/tickets/${id}`

  await api(managerA.cookie, 'POST', `${base}/messages`, { body: 'First staff reply' })
  assert.equal(forTicket((await clientInbox(adminA)).items, ticket.number, 'SUPPORT_TICKET_REPLY').length, 1)
  assert.equal(forTicket((await clientInbox(memberA)).items, ticket.number).length, 0, 'non-participant member')
  assert.equal(forTicket((await clientInbox(adminB)).items, ticket.number).length, 0, 'other organization')

  await api(managerA.cookie, 'PATCH', `${base}/assignment`, { assigneeId: agentA.id })
  assert.equal(forTicket((await staffInbox(agentA)).items, ticket.number, 'SUPPORT_TICKET_ASSIGNED').length, 1)
  assert.equal(forTicket((await staffInbox(managerA)).items, ticket.number, 'SUPPORT_TICKET_ASSIGNED').length, 0)

  await api(memberA.cookie, 'POST', `/client/support/tickets/${ticket.number}/messages`, { body: 'Member joins' })
  assert.equal(forTicket((await staffInbox(agentA)).items, ticket.number, 'SUPPORT_TICKET_REPLY').length, 1)
  assert.equal(forTicket((await staffInbox(managerA)).items, ticket.number, 'SUPPORT_TICKET_REPLY').length, 0)
  assert.equal(forTicket((await clientInbox(adminA)).items, ticket.number, 'SUPPORT_TICKET_REPLY').length, 2)
  assert.equal(forTicket((await clientInbox(memberA)).items, ticket.number, 'SUPPORT_TICKET_REPLY').length, 0)

  await api(managerA.cookie, 'PATCH', `${base}/status`, { status: 'RESOLVED' })
  const statusNotes = forTicket((await clientInbox(memberA)).items, ticket.number, 'SUPPORT_TICKET_STATUS_CHANGED')
  assert.equal(statusNotes.length, 1)
  assert.match(statusNotes[0].title, /resolved/)
  assert.equal(forTicket((await staffInbox(agentA)).items, ticket.number, 'SUPPORT_TICKET_STATUS_CHANGED').length, 1)

  await api(adminA.cookie, 'PATCH', `/client/support/tickets/${ticket.number}/status`, { status: 'CLOSED' })
  assert.equal(forTicket((await staffInbox(agentA)).items, ticket.number, 'SUPPORT_TICKET_STATUS_CHANGED').length, 2)
  assert.equal(forTicket((await clientInbox(adminA)).items, ticket.number, 'SUPPORT_TICKET_STATUS_CHANGED').length, 1)
})

test('staff-opened tickets notify every eligible client in that organization only', async () => {
  const created = await api(managerA.cookie, 'POST', '/staff/support/tickets', {
    subject: 'Scheduled maintenance',
    category: 'PROJECT',
    message: 'Heads-up about tonight.',
  })
  const number = (created.body.data as { ticketNumber: string }).ticketNumber
  for (const actor of [adminA, memberA, viewerA]) {
    assert.equal(forTicket((await clientInbox(actor)).items, number, 'SUPPORT_TICKET_CREATED').length, 1)
  }
  assert.equal(forTicket((await clientInbox(adminB)).items, number).length, 0)
  assert.equal(forTicket((await staffInbox(managerA)).items, number).length, 0, 'actor is not notified')
})

test('client notification DTO exposes no internal identifiers', async () => {
  const { items } = await clientInbox(adminA)
  assert.ok(items.length > 0)
  for (const item of items) {
    assert.deepEqual(Object.keys(item).sort(), ['body', 'category', 'createdAt', 'id', 'readAt', 'ticketNumber', 'title', 'type'])
    const { id, ...rest } = item
    assert.match(id, UUID)
    assert.doesNotMatch(JSON.stringify(rest), UUID)
  }
})

test('read, read-all, and unread counts are per recipient', async () => {
  await clientTicket(memberA, { subject: 'Read state A' })
  const ticket = await clientTicket(memberA, { subject: 'Read state B' })
  const id = await staffTicketId(managerA, ticket.number)
  await api(managerA.cookie, 'POST', `/staff/support/tickets/${id}/messages`, { body: 'Reply 1' })
  await api(managerA.cookie, 'POST', `/staff/support/tickets/${id}/messages`, { body: 'Reply 2' })

  const before = await clientInbox(memberA)
  assert.ok(before.meta.unread >= 2)
  const unreadOnly = await clientInbox(memberA, '?unread=true')
  assert.ok(unreadOnly.items.every((item) => item.readAt === null))
  assert.equal(unreadOnly.meta.total, before.meta.unread)

  const target = unreadOnly.items[0]
  const read = await api(memberA.cookie, 'POST', `/client/notifications/${target.id}/read`)
  assert.equal(read.status, 200)
  const readAt = (read.body.data as Item).readAt
  assert.ok(readAt)
  const again = await api(memberA.cookie, 'POST', `/client/notifications/${target.id}/read`)
  assert.equal((again.body.data as Item).readAt, readAt, 'read is idempotent')
  assert.equal((await clientInbox(memberA)).meta.unread, before.meta.unread - 1)

  const managerUnread = (await staffInbox(managerA)).meta.unread
  const all = await api(memberA.cookie, 'POST', '/client/notifications/read-all')
  assert.equal(all.status, 200)
  assert.equal((all.body.data as { updated: number }).updated, before.meta.unread - 1)
  assert.equal((await clientInbox(memberA)).meta.unread, 0)
  assert.equal((await staffInbox(managerA)).meta.unread, managerUnread, 'other recipients are untouched')

  const staffAll = await api(managerA.cookie, 'POST', '/staff/notifications/read-all')
  assert.equal((staffAll.body.data as { updated: number }).updated, managerUnread)
  assert.equal((await staffInbox(managerA)).meta.unread, 0)
})

test('notification A cannot be read or changed by user B', async () => {
  const ticket = await clientTicket(adminA, { subject: 'Ownership probe' })
  const staffNote = forTicket((await staffInbox(managerA)).items, ticket.number)[0]
  const id = await staffTicketId(managerA, ticket.number)
  await api(managerA.cookie, 'POST', `/staff/support/tickets/${id}/messages`, { body: 'Reply' })
  const clientNote = forTicket((await clientInbox(adminA)).items, ticket.number)[0]
  assert.ok(staffNote && clientNote)

  const attempts: Array<[Actor, string]> = [
    [memberA, `/client/notifications/${clientNote.id}`],
    [adminB, `/client/notifications/${clientNote.id}`],
    [adminA, `/client/notifications/${staffNote.id}`],
    [agentA, `/staff/notifications/${staffNote.id}`],
    [managerB, `/staff/notifications/${staffNote.id}`],
    [managerA, `/staff/notifications/${clientNote.id}`],
  ]
  for (const [actor, path] of attempts) {
    assert.equal((await api(actor.cookie, 'GET', path)).status, 404, path)
    assert.equal((await api(actor.cookie, 'POST', `${path}/read`)).status, 404, path)
  }
  assert.equal((await api(adminA.cookie, 'GET', `/staff/notifications/${staffNote.id}`)).status, 401)
  assert.equal((await api(managerA.cookie, 'GET', `/client/notifications/${clientNote.id}`)).status, 401)
  assert.equal((await api(adminA.cookie, 'POST', '/staff/notifications/read-all')).status, 401)
  assert.equal((await api(managerA.cookie, 'POST', '/client/notifications/read-all')).status, 401)

  const unchanged = await ctx.pool.query('SELECT read_at FROM notifications WHERE id = ANY($1::uuid[])', [
    [clientNote.id, staffNote.id],
  ])
  assert.ok(unchanged.rows.every((row) => row.read_at === null))
})

test('notification endpoints reject forged owners and invalid input', async () => {
  const { items } = await clientInbox(adminA)
  const id = items[0].id
  const forged = [
    { clientUserId: memberA.id },
    { staffUserId: managerA.id },
    { organizationId: beta.id },
    { recipientType: 'STAFF' },
  ]
  for (const body of forged) {
    assert.equal((await api(adminA.cookie, 'POST', `/client/notifications/${id}/read`, body)).status, 400)
    assert.equal((await api(adminA.cookie, 'POST', '/client/notifications/read-all', body)).status, 400)
  }
  for (const query of ['?limit=51', '?unread=yes', '?page=0', '?clientUserId=x', `?organizationId=${beta.id}`]) {
    assert.equal((await api(adminA.cookie, 'GET', `/client/notifications${query}`)).status, 400, query)
    assert.equal((await api(managerA.cookie, 'GET', `/staff/notifications${query}`)).status, 400, query)
  }
  assert.equal((await api(adminA.cookie, 'GET', '/client/notifications/not-a-uuid')).status, 400)
  assert.equal((await api('', 'GET', '/client/notifications')).status, 401)
  assert.equal((await api('', 'GET', '/staff/notifications')).status, 401)
})

test('preferences are per identity and suppress in-app delivery', async () => {
  const defaults = await api(viewerA.cookie, 'GET', '/client/notification-preferences')
  assert.deepEqual(defaults.body.data, [{ category: 'SUPPORT', inApp: true }])

  for (const body of [
    { preferences: [{ category: 'BILLING', inApp: false }] },
    { preferences: [{ category: 'SUPPORT', inApp: 'no' }] },
    { preferences: [{ category: 'SUPPORT', inApp: false, email: true }] },
    { preferences: [{ category: 'SUPPORT', inApp: false }], clientUserId: memberA.id },
    { preferences: [{ category: 'SUPPORT', inApp: false }, { category: 'SUPPORT', inApp: true }] },
  ]) {
    assert.equal((await api(viewerA.cookie, 'PATCH', '/client/notification-preferences', body)).status, 400)
  }

  const off = await api(viewerA.cookie, 'PATCH', '/client/notification-preferences', {
    preferences: [{ category: 'SUPPORT', inApp: false }],
  })
  assert.deepEqual(off.body.data, [{ category: 'SUPPORT', inApp: false }])
  assert.deepEqual((await api(memberA.cookie, 'GET', '/client/notification-preferences')).body.data, [
    { category: 'SUPPORT', inApp: true },
  ])
  assert.deepEqual((await api(managerA.cookie, 'GET', '/staff/notification-preferences')).body.data, [
    { category: 'SUPPORT', inApp: true },
  ])

  const created = await api(managerA.cookie, 'POST', '/staff/support/tickets', {
    subject: 'Preference probe',
    category: 'GENERAL',
    message: 'x',
  })
  const number = (created.body.data as { ticketNumber: string }).ticketNumber
  assert.equal(forTicket((await clientInbox(viewerA)).items, number).length, 0)
  assert.equal(forTicket((await clientInbox(memberA)).items, number).length, 1)

  await api(managerA.cookie, 'PATCH', '/staff/notification-preferences', { preferences: [{ category: 'SUPPORT', inApp: false }] })
  const quiet = await clientTicket(adminA, { subject: 'Staff muted' })
  assert.equal(forTicket((await staffInbox(managerA)).items, quiet.number).length, 0)
  await api(managerA.cookie, 'PATCH', '/staff/notification-preferences', { preferences: [{ category: 'SUPPORT', inApp: true }] })
  await api(viewerA.cookie, 'PATCH', '/client/notification-preferences', { preferences: [{ category: 'SUPPORT', inApp: true }] })
  assert.equal((await api(adminA.cookie, 'PATCH', '/staff/notification-preferences', { preferences: [] })).status, 401)
})

test('disabled or out-of-org recipients are never notified', async () => {
  const ticket = await clientTicket(adminA, { subject: 'Recipient hygiene' })
  const id = await staffTicketId(managerA, ticket.number)
  await setClientUserStatus(ctx.pool, viewerA.id, 'DISABLED')
  await setStaffUserStatus(ctx.pool, agentA.id, 'DISABLED')
  try {
    const created = await api(managerA.cookie, 'POST', '/staff/support/tickets', {
      subject: 'After disable',
      category: 'GENERAL',
      message: 'x',
    })
    const number = (created.body.data as { ticketNumber: string }).ticketNumber
    const rows = await ctx.pool.query<{ client_user_id: string | null; staff_user_id: string | null; organization_id: string }>(
      `SELECT n.client_user_id, n.staff_user_id, n.organization_id FROM notifications n
       JOIN support_tickets t ON t.id = n.support_ticket_id WHERE t.ticket_number = $1`,
      [number],
    )
    const clientIds = rows.rows.map((row) => row.client_user_id)
    assert.ok(clientIds.includes(adminA.id) && clientIds.includes(memberA.id))
    assert.equal(clientIds.includes(viewerA.id), false)
    assert.ok(rows.rows.every((row) => row.organization_id === alpha.id))

    const assign = await api(managerA.cookie, 'PATCH', `/staff/support/tickets/${id}/assignment`, { assigneeId: agentA.id })
    assert.equal(assign.status, 400)
  } finally {
    await setClientUserStatus(ctx.pool, viewerA.id, 'ACTIVE')
    await setStaffUserStatus(ctx.pool, agentA.id, 'ACTIVE')
  }

  const crossOrg = await ctx.pool.query(
    `SELECT count(*)::int AS n FROM notifications n
     LEFT JOIN client_user_organizations cuo ON cuo.client_user_id = n.client_user_id AND cuo.organization_id = n.organization_id
     LEFT JOIN staff_user_organizations suo ON suo.staff_user_id = n.staff_user_id AND suo.organization_id = n.organization_id
     WHERE (n.recipient_type = 'CLIENT' AND cuo.client_user_id IS NULL) OR (n.recipient_type = 'STAFF' AND suo.staff_user_id IS NULL)`,
  )
  assert.equal(crossOrg.rows[0].n, 0, 'every notification belongs to a recipient in the same organization')
})

test('duplicate events create one notification per recipient', async () => {
  const ticket = await clientTicket(adminA, { subject: 'Dedupe' })
  const id = await staffTicketId(managerA, ticket.number)
  const request = {
    recipients: [
      { type: 'CLIENT' as const, clientUserId: adminA.id },
      { type: 'CLIENT' as const, clientUserId: adminA.id },
      { type: 'STAFF' as const, staffUserId: managerA.id },
    ],
    organizationId: alpha.id,
    type: 'SUPPORT_TICKET_STATUS_CHANGED' as const,
    title: 'Dedupe probe',
    body: 'x',
    supportTicketId: id,
    eventKey: `TEST-DEDUPE:${id}`,
  }
  await withTransaction(ctx.pool, (db) => createNotifications(db, request))
  await withTransaction(ctx.pool, (db) => createNotifications(db, request))
  const rows = await ctx.pool.query('SELECT recipient_type FROM notifications WHERE event_key = $1 ORDER BY recipient_type', [
    request.eventKey,
  ])
  assert.deepEqual(rows.rows.map((row) => row.recipient_type), ['CLIENT', 'STAFF'])

  await assert.rejects(
    withTransaction(ctx.pool, (db) => createNotifications(db, { ...request, organizationId: beta.id, eventKey: 'TEST-CROSS' })),
    'a notification cannot point at another organization’s ticket',
  )
})
