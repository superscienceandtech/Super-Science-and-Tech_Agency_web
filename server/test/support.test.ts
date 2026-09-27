import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { setStaffUserStatus } from '../src/auth/staffUserRepository.ts'
import { ROLE_PERMISSIONS, type RoleKey } from '../src/auth/roles.ts'
import { setClientUserStatus } from '../src/client/clientUserRepository.ts'
import { createTestApp, json } from './helpers.ts'
import { supportHarness, UUID, type Body } from './supportFixtures.ts'

const ctx = await createTestApp()
after(async () => {
  await ctx.pool.end()
})

const { api, createOrg, staff, client, clientTicket, staffTicketId } = supportHarness(ctx)

const alpha = await createOrg('Alpha Robotics', 'alpha-robotics')
const beta = await createOrg('Beta Biotech', 'beta-biotech')

const managerA = await staff('support-manager-a@example.com', 'MANAGER', [alpha.id])
const agentA = await staff('support-agent-a@example.com', 'STAFF', [alpha.id])
const viewerA = await staff('support-viewer-a@example.com', 'VIEWER', [alpha.id])
const salesA = await staff('support-sales-a@example.com', 'SALES', [alpha.id])
const disabledAgentA = await staff('support-disabled-a@example.com', 'STAFF', [alpha.id])
const managerB = await staff('support-manager-b@example.com', 'MANAGER', [beta.id])
const agentB = await staff('support-agent-b@example.com', 'STAFF', [beta.id])
const multiManager = await staff('support-multi@example.com', 'MANAGER', [alpha.id, beta.id])
await setStaffUserStatus(ctx.pool, disabledAgentA.id, 'DISABLED')

const clientAdminA = await client('alpha-admin@example.com', 'Alice Alpha', alpha.id, 'CLIENT_ADMIN')
const clientMemberA = await client('alpha-member@example.com', 'Milo Alpha', alpha.id, 'CLIENT_MEMBER')
const clientViewerA = await client('alpha-viewer@example.com', 'Vera Alpha', alpha.id, 'CLIENT_VIEWER')
const clientAdminB = await client('beta-admin@example.com', 'Bella Beta', beta.id, 'CLIENT_ADMIN')

type StaffTicket = Body & {
  id: string
  ticketNumber: string
  status: string
  priority: string
  category: string
  organizationId: string
  assignee: { id: string; displayName: string } | null
  allowedStatuses: string[]
  messageCount: number
}
type ClientTicket = Body & { number: string; status: string; allowedStatuses: string[]; acceptsReplies: boolean }

const staffGet = async (cookie: string, path: string) => {
  const response = await api(cookie, 'GET', `/staff/support/tickets${path}`)
  return response
}

async function auditActions(ticketId: string) {
  const result = await ctx.pool.query<{ action: string; metadata: Body }>(
    `SELECT action, metadata FROM security_audit_events
     WHERE resource_type = 'support_ticket' AND resource_id = $1 ORDER BY occurred_at, id`,
    [ticketId],
  )
  return result.rows
}

test('database role grants for support match the code role matrix', async () => {
  const result = await ctx.pool.query<{ role: string; key: string }>(
    `SELECT r.key AS role, p.key FROM role_permissions rp
     JOIN roles r ON r.id = rp.role_id JOIN permissions p ON p.id = rp.permission_id
     WHERE p.key LIKE 'support.%' ORDER BY r.key, p.key`,
  )
  for (const role of Object.keys(ROLE_PERMISSIONS) as RoleKey[]) {
    const db = result.rows.filter((row) => row.role === role).map((row) => row.key).sort()
    const code = ROLE_PERMISSIONS[role].filter((key) => key.startsWith('support.')).sort()
    assert.deepEqual(db, code, role)
  }
  assert.deepEqual(ROLE_PERMISSIONS.VIEWER.filter((key) => key.startsWith('support.')), ['support.tickets.read'])
  assert.equal(ROLE_PERMISSIONS.SALES.some((key) => key.startsWith('support.')), false)

  const clientGrants = await ctx.pool.query<{ role: string; keys: string[] }>(
    `SELECT r.key AS role, array_agg(p.key ORDER BY p.key) AS keys FROM client_role_permissions rp
     JOIN client_roles r ON r.id = rp.role_id JOIN client_permissions p ON p.id = rp.permission_id
     WHERE p.key LIKE 'portal.support.%' GROUP BY r.key`,
  )
  const byRole = Object.fromEntries(clientGrants.rows.map((row) => [row.role, row.keys]))
  assert.deepEqual(byRole.CLIENT_VIEWER, ['portal.support.read'])
  assert.deepEqual(byRole.CLIENT_MEMBER, ['portal.support.create', 'portal.support.read', 'portal.support.reply'])
  assert.deepEqual(byRole.CLIENT_ADMIN, [
    'portal.support.create',
    'portal.support.read',
    'portal.support.reply',
    'portal.support.update',
  ])
  const leaked = await ctx.pool.query(
    `SELECT 1 FROM client_permissions WHERE key LIKE 'support.%' UNION ALL
     SELECT 1 FROM permissions WHERE key LIKE 'portal.%'`,
  )
  assert.equal(leaked.rowCount, 0)
})

test('client creates a ticket with session-derived identity and a UUID-free DTO', async () => {
  const created = (await clientTicket(clientMemberA, { priority: 'HIGH', category: 'BILLING' })) as ClientTicket
  assert.match(created.number, /^SUP-\d{6,}$/)
  assert.equal(created.status, 'NEW')
  assert.equal(created.priority, 'HIGH')
  assert.equal(created.openedBy, 'Milo Alpha')
  assert.equal(created.messageCount, 1)
  assert.deepEqual(created.allowedStatuses, [], 'CLIENT_MEMBER has no portal.support.update')
  assert.doesNotMatch(JSON.stringify(created), UUID)
  for (const key of ['id', 'organizationId', 'assignee', 'creator']) assert.equal(key in created, false, key)

  const row = await ctx.pool.query(
    `SELECT t.organization_id, t.creator_type, t.created_by_client_user_id, m.sender_type, m.sender_client_user_id
     FROM support_tickets t JOIN support_ticket_messages m ON m.ticket_id = t.id WHERE t.ticket_number = $1`,
    [created.number],
  )
  assert.deepEqual(row.rows[0], {
    organization_id: alpha.id,
    creator_type: 'CLIENT',
    created_by_client_user_id: clientMemberA.id,
    sender_type: 'CLIENT',
    sender_client_user_id: clientMemberA.id,
  })

  const admin = (await api(clientAdminA.cookie, 'GET', `/client/support/tickets/${created.number}`)).body.data as ClientTicket
  assert.deepEqual(admin.allowedStatuses, ['CLOSED'])
})

test('client create rejects forged identity, unknown fields, and invalid values', async () => {
  const valid = { subject: 'Access issue', category: 'ACCESS', message: 'Cannot open the report.' }
  const cases: Body[] = [
    { ...valid, organizationId: beta.id },
    { ...valid, senderType: 'STAFF' },
    { ...valid, senderId: clientAdminB.id },
    { ...valid, createdByStaffUserId: managerA.id },
    { ...valid, status: 'CLOSED' },
    { ...valid, priority: 'URGENT' },
    { ...valid, category: 'SALES' },
    { ...valid, subject: '   ' },
    { ...valid, subject: 'x'.repeat(201) },
    { ...valid, message: '' },
    { ...valid, message: 'x'.repeat(10_001) },
    { subject: 'Missing fields' },
  ]
  const before = await ctx.pool.query('SELECT count(*)::int AS n FROM support_tickets')
  for (const body of cases) {
    const response = await api(clientAdminA.cookie, 'POST', '/client/support/tickets', body)
    assert.equal(response.status, 400, JSON.stringify(body).slice(0, 80))
    assert.equal((response.body.error as Body).code, 'VALIDATION_ERROR')
    assert.doesNotMatch(JSON.stringify(response.body), /at .*\.ts|stack/i)
  }
  const afterCount = await ctx.pool.query('SELECT count(*)::int AS n FROM support_tickets')
  assert.equal(afterCount.rows[0].n, before.rows[0].n)
})

test('client permissions gate support routes', async () => {
  const viewerCreate = await api(clientViewerA.cookie, 'POST', '/client/support/tickets', {
    subject: 'Viewer',
    category: 'GENERAL',
    message: 'Should not be allowed.',
  })
  assert.equal(viewerCreate.status, 403)
  assert.equal((await api(clientViewerA.cookie, 'GET', '/client/support/tickets')).status, 200)

  const ticket = await clientTicket(clientAdminA)
  const viewerReply = await api(clientViewerA.cookie, 'POST', `/client/support/tickets/${ticket.number}/messages`, { body: 'Hi' })
  assert.equal(viewerReply.status, 403)
  const memberStatus = await api(clientMemberA.cookie, 'PATCH', `/client/support/tickets/${ticket.number}/status`, { status: 'CLOSED' })
  assert.equal(memberStatus.status, 403)
  const anonymous = await api('', 'GET', '/client/support/tickets')
  assert.equal(anonymous.status, 401)
})

test('Alpha client cannot read or change Beta tickets, and numbers are validated', async () => {
  const betaTicket = await clientTicket(clientAdminB, { subject: 'Beta-only secret subject' })
  const base = `/client/support/tickets/${betaTicket.number}`
  assert.equal((await api(clientAdminA.cookie, 'GET', base)).status, 404)
  assert.equal((await api(clientAdminA.cookie, 'GET', `${base}/messages`)).status, 404)
  assert.equal((await api(clientAdminA.cookie, 'POST', `${base}/messages`, { body: 'IDOR attempt' })).status, 404)
  assert.equal((await api(clientAdminA.cookie, 'PATCH', `${base}/status`, { status: 'CLOSED' })).status, 404)

  const list = await api(clientAdminA.cookie, 'GET', '/client/support/tickets?limit=100')
  assert.doesNotMatch(JSON.stringify(list.body), /Beta-only secret subject/)
  assert.equal((await api(clientAdminA.cookie, 'GET', `/client/support/tickets?organizationId=${beta.id}`)).status, 400)

  for (const bad of ['123', 'SUP-1', 'INV-000001', betaTicket.number.toLowerCase()]) {
    assert.equal((await api(clientAdminA.cookie, 'GET', `/client/support/tickets/${bad}`)).status, 400, bad)
  }
  const stillOpen = await api(clientAdminB.cookie, 'GET', base)
  assert.equal((stillOpen.body.data as ClientTicket).status, 'NEW')
  const messages = await ctx.pool.query(
    `SELECT count(*)::int AS n FROM support_ticket_messages m JOIN support_tickets t ON t.id = m.ticket_id WHERE t.ticket_number = $1`,
    [betaTicket.number],
  )
  assert.equal(messages.rows[0].n, 1)
})

test('Beta staff cannot read or change Alpha tickets; filters cannot widen scope', async () => {
  const ticket = await clientTicket(clientAdminA, { subject: 'Alpha confidential rollout' })
  const id = await staffTicketId(managerA, ticket.number)
  const base = `/staff/support/tickets/${id}`
  assert.equal((await api(managerB.cookie, 'GET', base)).status, 404)
  assert.equal((await api(managerB.cookie, 'GET', `${base}/messages`)).status, 404)
  assert.equal((await api(managerB.cookie, 'POST', `${base}/messages`, { body: 'IDOR' })).status, 404)
  assert.equal((await api(managerB.cookie, 'PATCH', `${base}/status`, { status: 'OPEN' })).status, 404)
  assert.equal((await api(managerB.cookie, 'PATCH', `${base}/priority`, { priority: 'LOW' })).status, 404)
  assert.equal((await api(managerB.cookie, 'PATCH', `${base}/category`, { category: 'OTHER' })).status, 404)
  assert.equal((await api(managerB.cookie, 'PATCH', `${base}/assignment`, { assigneeId: managerB.id })).status, 404)
  assert.equal((await api(managerB.cookie, 'GET', `${base}/assignees`)).status, 404)

  const widened = await staffGet(managerB.cookie, `?organizationId=${alpha.id}`)
  assert.equal(widened.status, 200)
  assert.equal((widened.body.meta as Body).total, 0)
  const search = await staffGet(managerB.cookie, '?q=confidential')
  assert.equal((search.body.meta as Body).total, 0)

  // The default test admin creates organizations but belongs to none: ADMIN is not all organizations.
  const admin = await api(ctx.cookie, 'GET', '/staff/support/tickets')
  assert.equal(admin.status, 200)
  assert.equal((admin.body.meta as Body).total, 0)
  assert.equal((await api(ctx.cookie, 'GET', base)).status, 404)

  const multi = await staffGet(multiManager.cookie, '?limit=100')
  const orgs = new Set((multi.body.data as StaffTicket[]).map((row) => row.organizationId))
  assert.deepEqual([...orgs].sort(), [alpha.id, beta.id].sort())

  const betaRow = (await ctx.pool.query('SELECT status FROM support_tickets WHERE id = $1', [id])).rows[0]
  assert.equal(betaRow.status, 'NEW')
})

test('staff and client sessions cannot cross API boundaries', async () => {
  assert.equal((await api(clientAdminA.cookie, 'GET', '/staff/support/tickets')).status, 401)
  assert.equal((await api(clientAdminA.cookie, 'GET', '/staff/notifications')).status, 401)
  assert.equal((await api(managerA.cookie, 'GET', '/client/support/tickets')).status, 401)
  assert.equal((await api(managerA.cookie, 'GET', '/client/notifications')).status, 401)
  // With both cookies present each API still resolves only its own identity.
  const both = `${managerA.cookie}; ${clientAdminA.cookie}`
  const staffNotifications = await api(both, 'GET', '/staff/notifications')
  const clientNotifications = await api(both, 'GET', '/client/notifications')
  assert.equal(staffNotifications.status, 200)
  assert.equal(clientNotifications.status, 200)
  assert.ok((staffNotifications.body.data as Body[]).every((row) => 'organizationName' in row))
  assert.ok((clientNotifications.body.data as Body[]).every((row) => !('organizationName' in row)))
})

test('staff role permissions: STAFF replies, VIEWER reads, SALES has no access', async () => {
  const ticket = await clientTicket(clientAdminA)
  const id = await staffTicketId(managerA, ticket.number)
  const base = `/staff/support/tickets/${id}`

  const agentView = (await api(agentA.cookie, 'GET', base)).body.data as StaffTicket
  assert.deepEqual(agentView.allowedStatuses, [])
  assert.equal((await api(agentA.cookie, 'POST', `${base}/messages`, { body: 'Looking into it.' })).status, 201)
  assert.equal((await api(agentA.cookie, 'PATCH', `${base}/status`, { status: 'PENDING' })).status, 403)
  assert.equal((await api(agentA.cookie, 'PATCH', `${base}/assignment`, { assigneeId: agentA.id })).status, 403)
  assert.equal((await api(agentA.cookie, 'GET', `${base}/assignees`)).status, 403)
  const agentCreate = await api(agentA.cookie, 'POST', '/staff/support/tickets', {
    subject: 'x',
    category: 'GENERAL',
    message: 'y',
  })
  assert.equal(agentCreate.status, 403)

  assert.equal((await api(viewerA.cookie, 'GET', base)).status, 200)
  assert.equal((await api(viewerA.cookie, 'POST', `${base}/messages`, { body: 'Viewer reply' })).status, 403)
  assert.equal((await api(viewerA.cookie, 'PATCH', `${base}/priority`, { priority: 'LOW' })).status, 403)

  assert.equal((await api(salesA.cookie, 'GET', '/staff/support/tickets')).status, 403)
  assert.equal((await api(salesA.cookie, 'GET', base)).status, 403)
})

test('lifecycle: auto-transitions, allowed transitions, closed is terminal', async () => {
  const ticket = await clientTicket(clientAdminA, { subject: 'Lifecycle ticket' })
  const id = await staffTicketId(managerA, ticket.number)
  const base = `/staff/support/tickets/${id}`
  const clientBase = `/client/support/tickets/${ticket.number}`

  const initial = (await api(managerA.cookie, 'GET', base)).body.data as StaffTicket
  assert.deepEqual(initial.allowedStatuses, ['OPEN', 'CLOSED'])

  const reply = await api(managerA.cookie, 'POST', `${base}/messages`, { body: 'We are on it.' })
  assert.equal(reply.status, 201)
  assert.equal(((await api(managerA.cookie, 'GET', base)).body.data as StaffTicket).status, 'OPEN')

  assert.equal((await api(managerA.cookie, 'PATCH', `${base}/status`, { status: 'NEW' })).status, 409)
  assert.equal((await api(managerA.cookie, 'PATCH', `${base}/status`, { status: 'DONE' })).status, 400)
  assert.equal((await api(managerA.cookie, 'PATCH', `${base}/status`, { status: 'PENDING', note: 'x' })).status, 400)
  assert.equal((await api(managerA.cookie, 'PATCH', `${base}/status`, { status: 'PENDING' })).status, 200)

  const clientReply = await api(clientAdminA.cookie, 'POST', `${clientBase}/messages`, { body: 'Here are the details.' })
  assert.equal(clientReply.status, 201)
  assert.equal(((await api(clientAdminA.cookie, 'GET', clientBase)).body.data as ClientTicket).status, 'OPEN')

  assert.equal((await api(clientAdminA.cookie, 'PATCH', `${clientBase}/status`, { status: 'OPEN' })).status, 409)
  assert.equal((await api(clientAdminA.cookie, 'PATCH', `${clientBase}/status`, { status: 'RESOLVED' })).status, 409)
  assert.equal((await api(clientAdminA.cookie, 'PATCH', `${clientBase}/status`, { status: 'PENDING' })).status, 409)

  const resolved = await api(managerA.cookie, 'PATCH', `${base}/status`, { status: 'RESOLVED' })
  assert.equal(resolved.status, 200)
  assert.ok((resolved.body.data as Body).resolvedAt)
  const clientView = (await api(clientAdminA.cookie, 'GET', clientBase)).body.data as ClientTicket
  assert.deepEqual(clientView.allowedStatuses, ['OPEN', 'CLOSED'])

  const reopened = await api(clientAdminA.cookie, 'PATCH', `${clientBase}/status`, { status: 'OPEN' })
  assert.equal(reopened.status, 200)
  assert.equal((reopened.body.data as Body).resolvedAt, null)

  const closed = await api(clientAdminA.cookie, 'PATCH', `${clientBase}/status`, { status: 'CLOSED' })
  assert.equal(closed.status, 200)
  const closedView = closed.body.data as ClientTicket
  assert.equal(closedView.acceptsReplies, false)
  assert.deepEqual(closedView.allowedStatuses, [])
  assert.ok(closedView.closedAt)

  assert.equal((await api(clientAdminA.cookie, 'POST', `${clientBase}/messages`, { body: 'After close' })).status, 409)
  assert.equal((await api(managerA.cookie, 'POST', `${base}/messages`, { body: 'After close' })).status, 409)
  assert.equal((await api(managerA.cookie, 'PATCH', `${base}/status`, { status: 'OPEN' })).status, 409)
  assert.equal((await api(managerA.cookie, 'PATCH', `${base}/priority`, { priority: 'LOW' })).status, 409)
  assert.equal((await api(managerA.cookie, 'PATCH', `${base}/category`, { category: 'OTHER' })).status, 409)
  assert.equal((await api(managerA.cookie, 'PATCH', `${base}/assignment`, { assigneeId: agentA.id })).status, 409)

  const statusAudits = (await auditActions(id)).filter((row) => row.action === 'SUPPORT_TICKET_STATUS_CHANGED')
  assert.deepEqual(
    statusAudits.map((row) => `${row.metadata.fromStatus}>${row.metadata.toStatus}`),
    ['NEW>OPEN', 'OPEN>PENDING', 'PENDING>OPEN', 'OPEN>RESOLVED', 'RESOLVED>OPEN', 'OPEN>CLOSED'],
  )
})

test('client thread hides staff identity; staff thread shows it', async () => {
  const ticket = await clientTicket(clientAdminA)
  const id = await staffTicketId(managerA, ticket.number)
  await api(agentA.cookie, 'POST', `/staff/support/tickets/${id}/messages`, { body: 'Agent answer' })
  await api(clientMemberA.cookie, 'POST', `/client/support/tickets/${ticket.number}/messages`, { body: 'Member follow-up' })

  const clientThread = await api(clientAdminA.cookie, 'GET', `/client/support/tickets/${ticket.number}/messages`)
  const messages = clientThread.body.data as Array<Body>
  assert.deepEqual(
    messages.map((m) => [m.position, m.senderType, m.senderName, m.mine]),
    [
      [1, 'CLIENT', 'Alice Alpha', true],
      [2, 'STAFF', 'Support team', false],
      [3, 'CLIENT', 'Milo Alpha', false],
    ],
  )
  const serialized = JSON.stringify(clientThread.body)
  assert.doesNotMatch(serialized, UUID)
  assert.doesNotMatch(serialized, /support-agent-a@example\.com/)

  const staffThread = await api(managerA.cookie, 'GET', `/staff/support/tickets/${id}/messages`)
  const staffMessages = staffThread.body.data as Array<Body>
  assert.equal(staffMessages[1].senderName, 'support-agent-a@example.com')
  assert.equal((staffThread.body.meta as Body).total, 3)
  assert.equal((await api(managerA.cookie, 'GET', `/staff/support/tickets/${id}/messages?limit=201`)).status, 400)
  const paged = await api(managerA.cookie, 'GET', `/staff/support/tickets/${id}/messages?limit=1&page=3`)
  assert.equal(((paged.body.data as Body[])[0]).body, 'Member follow-up')
  const clientPaged = await api(clientAdminA.cookie, 'GET', `/client/support/tickets/${ticket.number}/messages?limit=1&page=2`)
  assert.equal(((clientPaged.body.data as Body[])[0]).position, 2)
})

test('assignment is org-safe and audited', async () => {
  const ticket = await clientTicket(clientAdminA, { subject: 'Assignment ticket' })
  const id = await staffTicketId(managerA, ticket.number)
  const base = `/staff/support/tickets/${id}`

  const assignees = (await api(managerA.cookie, 'GET', `${base}/assignees`)).body.data as Array<{ id: string }>
  const ids = assignees.map((row) => row.id)
  for (const eligible of [managerA.id, agentA.id, viewerA.id, multiManager.id]) assert.ok(ids.includes(eligible))
  for (const ineligible of [salesA.id, disabledAgentA.id, managerB.id, agentB.id]) assert.equal(ids.includes(ineligible), false)

  for (const [assigneeId, label] of [
    [agentB.id, 'other org staff'],
    [managerB.id, 'other org manager'],
    [salesA.id, 'no support permission'],
    [disabledAgentA.id, 'disabled'],
    ['6b1d0a44-8a39-4c5a-9f31-7f2d8e9b1c00', 'unknown'],
  ]) {
    const response = await api(managerA.cookie, 'PATCH', `${base}/assignment`, { assigneeId })
    assert.equal(response.status, 400, label)
  }
  assert.equal((await api(managerA.cookie, 'PATCH', `${base}/assignment`, { assigneeId: 'not-a-uuid' })).status, 400)
  assert.equal((await api(managerA.cookie, 'PATCH', `${base}/assignment`, { assigneeId: agentA.id, organizationId: beta.id })).status, 400)

  const assigned = await api(managerA.cookie, 'PATCH', `${base}/assignment`, { assigneeId: agentA.id })
  assert.equal(assigned.status, 200)
  assert.equal((assigned.body.data as StaffTicket).assignee?.id, agentA.id)
  assert.equal((await api(managerA.cookie, 'PATCH', `${base}/assignment`, { assigneeId: agentA.id })).status, 200)

  const mine = await staffGet(agentA.cookie, '?assignee=me')
  assert.ok((mine.body.data as StaffTicket[]).some((row) => row.id === id))
  const byId = await staffGet(managerA.cookie, `?assignee=${agentA.id}`)
  assert.ok((byId.body.data as StaffTicket[]).every((row) => row.assignee?.id === agentA.id))
  const unassigned = await staffGet(managerA.cookie, '?assignee=unassigned&limit=100')
  assert.equal((unassigned.body.data as StaffTicket[]).some((row) => row.id === id), false)

  const cleared = await api(managerA.cookie, 'PATCH', `${base}/assignment`, { assigneeId: null })
  assert.equal((cleared.body.data as StaffTicket).assignee, null)

  const actions = (await auditActions(id)).map((row) => row.action)
  assert.deepEqual(
    actions.filter((action) => action.includes('ASSIGN')),
    ['SUPPORT_TICKET_ASSIGNED', 'SUPPORT_TICKET_UNASSIGNED'],
  )
  const clientView = await api(clientAdminA.cookie, 'GET', `/client/support/tickets/${ticket.number}`)
  assert.doesNotMatch(JSON.stringify(clientView.body), /support-agent-a|assignee/i)
})

test('priority and category changes are audited and idempotent', async () => {
  const ticket = await clientTicket(clientAdminA)
  const id = await staffTicketId(managerA, ticket.number)
  const base = `/staff/support/tickets/${id}`
  assert.equal(((await api(managerA.cookie, 'PATCH', `${base}/priority`, { priority: 'URGENT' })).body.data as StaffTicket).priority, 'URGENT')
  await api(managerA.cookie, 'PATCH', `${base}/priority`, { priority: 'URGENT' })
  assert.equal(((await api(managerA.cookie, 'PATCH', `${base}/category`, { category: 'ACCESS' })).body.data as StaffTicket).category, 'ACCESS')
  assert.equal((await api(managerA.cookie, 'PATCH', `${base}/priority`, { priority: 'CRITICAL' })).status, 400)
  assert.equal((await api(managerA.cookie, 'PATCH', `${base}/category`, {})).status, 400)
  const audits = await auditActions(id)
  assert.equal(audits.filter((row) => row.action === 'SUPPORT_TICKET_PRIORITY_CHANGED').length, 1)
  const category = audits.find((row) => row.action === 'SUPPORT_TICKET_CATEGORY_CHANGED')
  assert.deepEqual([category?.metadata.fromCategory, category?.metadata.toCategory], ['TECHNICAL', 'ACCESS'])
})

test('staff create resolves organization from membership only', async () => {
  const body = { subject: 'Proactive maintenance notice', category: 'PROJECT', message: 'We will patch the server tonight.' }
  const created = await api(managerA.cookie, 'POST', '/staff/support/tickets', body)
  assert.equal(created.status, 201)
  const ticket = created.body.data as StaffTicket
  assert.equal(ticket.organizationId, alpha.id)
  assert.equal((ticket.creator as Body).type, 'STAFF')
  assert.equal(ticket.status, 'NEW')

  assert.equal((await api(managerA.cookie, 'POST', '/staff/support/tickets', { ...body, organizationId: beta.id })).status, 400)
  assert.equal((await api(multiManager.cookie, 'POST', '/staff/support/tickets', body)).status, 400)
  const explicit = await api(multiManager.cookie, 'POST', '/staff/support/tickets', { ...body, organizationId: beta.id })
  assert.equal((explicit.body.data as StaffTicket).organizationId, beta.id)
  assert.equal((await api(ctx.cookie, 'POST', '/staff/support/tickets', body)).status, 400)
  assert.equal((await api(managerA.cookie, 'POST', '/staff/support/tickets', { ...body, senderType: 'CLIENT' })).status, 400)

  const clientView = await api(clientMemberA.cookie, 'GET', `/client/support/tickets/${ticket.ticketNumber}`)
  assert.equal((clientView.body.data as Body).openedBy, 'Support team')
  const betaView = await api(clientAdminB.cookie, 'GET', `/client/support/tickets/${ticket.ticketNumber}`)
  assert.equal(betaView.status, 404)
})

test('staff list filters, search, and pagination run in SQL with strict queries', async () => {
  await clientTicket(clientAdminA, { subject: 'Invoice 100% mismatch', category: 'BILLING', priority: 'LOW' })
  await clientTicket(clientAdminA, { subject: 'Password reset link', category: 'ACCESS', priority: 'HIGH' })

  const billing = await staffGet(managerA.cookie, '?category=BILLING&priority=LOW')
  assert.ok((billing.body.data as StaffTicket[]).every((row) => row.category === 'BILLING' && row.priority === 'LOW'))
  assert.ok((billing.body.data as StaffTicket[]).length >= 1)

  const percent = await staffGet(managerA.cookie, `?q=${encodeURIComponent('100%')}`)
  assert.deepEqual((percent.body.data as StaffTicket[]).map((row) => row.subject), ['Invoice 100% mismatch'])
  const wildcard = await staffGet(managerA.cookie, `?q=${encodeURIComponent('%')}`)
  assert.deepEqual((wildcard.body.data as StaffTicket[]).map((row) => row.subject), ['Invoice 100% mismatch'])
  const injection = await staffGet(managerA.cookie, `?q=${encodeURIComponent("' OR 1=1 --")}`)
  assert.equal((injection.body.meta as Body).total, 0)
  const byOrgName = await staffGet(multiManager.cookie, '?q=Beta%20Biotech&limit=100')
  assert.ok((byOrgName.body.data as StaffTicket[]).every((row) => row.organizationId === beta.id))

  const newOnly = await staffGet(managerA.cookie, '?status=NEW&limit=100')
  assert.ok((newOnly.body.data as StaffTicket[]).every((row) => row.status === 'NEW'))

  const all = await staffGet(managerA.cookie, '?limit=100')
  const total = (all.body.meta as { total: number }).total
  const page2 = await staffGet(managerA.cookie, '?limit=2&page=2')
  assert.equal((page2.body.meta as { total: number }).total, total)
  assert.deepEqual(
    (page2.body.data as StaffTicket[]).map((row) => row.id),
    (all.body.data as StaffTicket[]).slice(2, 4).map((row) => row.id),
  )

  for (const bad of ['?limit=101', '?page=0', '?status=DONE', '?assignee=nobody', '?organizationId=x', '?sort=subject']) {
    assert.equal((await staffGet(managerA.cookie, bad)).status, 400, bad)
  }
  assert.equal((await api(managerA.cookie, 'GET', '/staff/support/tickets/not-a-uuid')).status, 400)
  assert.equal((await api(managerA.cookie, 'GET', '/staff/support/tickets/6b1d0a44-8a39-4c5a-9f31-7f2d8e9b1c00')).status, 404)
  assert.equal((await api(clientAdminA.cookie, 'GET', '/client/support/tickets?status=NEW&limit=101')).status, 400)
  assert.equal((await api(clientAdminA.cookie, 'GET', '/client/support/tickets?q=x')).status, 400)
})

test('audit rows are written for every event without message bodies', async () => {
  const secret = 'Sensitive body text 4242-4242'
  const ticket = await clientTicket(clientAdminA, { message: secret })
  const id = await staffTicketId(managerA, ticket.number)
  await api(managerA.cookie, 'POST', `/staff/support/tickets/${id}/messages`, { body: `${secret} reply` })
  const audits = await auditActions(id)
  assert.deepEqual(audits.map((row) => row.action), [
    'SUPPORT_TICKET_CREATED',
    'SUPPORT_TICKET_STATUS_CHANGED',
    'SUPPORT_TICKET_MESSAGE_CREATED',
  ])
  const all = await ctx.pool.query<{ text: string }>(
    `SELECT metadata::text AS text FROM security_audit_events WHERE action LIKE 'SUPPORT_%'`,
  )
  assert.ok(all.rows.length > 0)
  for (const row of all.rows) {
    assert.doesNotMatch(row.text, /Sensitive body text|"body"|"message"|password|token/i)
  }
  const actors = await ctx.pool.query(
    `SELECT DISTINCT actor_type, organization_id FROM security_audit_events WHERE resource_id = $1`,
    [id],
  )
  assert.deepEqual(actors.rows.map((row) => row.organization_id), actors.rows.map(() => alpha.id))
})

test('an audit failure rolls back ticket, message, status, and notifications', async () => {
  const ticket = await clientTicket(clientAdminA, { subject: 'Rollback probe' })
  const id = await staffTicketId(managerA, ticket.number)
  const counts = async () =>
    (
      await ctx.pool.query<{ tickets: number; messages: number; notifications: number; seq: string }>(
        `SELECT (SELECT count(*)::int FROM support_tickets) AS tickets,
                (SELECT count(*)::int FROM support_ticket_messages) AS messages,
                (SELECT count(*)::int FROM notifications) AS notifications,
                (SELECT next_value::text FROM commercial_number_sequences WHERE kind = 'SUPPORT_TICKET') AS seq`,
      )
    ).rows[0]
  const before = await counts()
  await ctx.pool.query(`
    CREATE FUNCTION p13_fail_support_audit() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      IF NEW.action LIKE 'SUPPORT_%' THEN RAISE EXCEPTION 'audit unavailable'; END IF;
      RETURN NEW;
    END $$;
    CREATE TRIGGER p13_fail_support_audit BEFORE INSERT ON security_audit_events
      FOR EACH ROW EXECUTE FUNCTION p13_fail_support_audit();
  `)
  try {
    const create = await api(clientAdminA.cookie, 'POST', '/client/support/tickets', {
      subject: 'Should roll back',
      category: 'GENERAL',
      message: 'x',
    })
    assert.equal(create.status, 503)
    assert.equal((await api(managerA.cookie, 'POST', `/staff/support/tickets/${id}/messages`, { body: 'x' })).status, 503)
    assert.equal((await api(managerA.cookie, 'PATCH', `/staff/support/tickets/${id}/status`, { status: 'OPEN' })).status, 503)
    assert.equal(
      (await api(managerA.cookie, 'PATCH', `/staff/support/tickets/${id}/assignment`, { assigneeId: agentA.id })).status,
      503,
    )
  } finally {
    await ctx.pool.query('DROP TRIGGER p13_fail_support_audit ON security_audit_events; DROP FUNCTION p13_fail_support_audit();')
  }
  assert.deepEqual(await counts(), before)
  const row = (await ctx.pool.query('SELECT status, assigned_staff_user_id FROM support_tickets WHERE id = $1', [id])).rows[0]
  assert.deepEqual(row, { status: 'NEW', assigned_staff_user_id: null })
})

test('concurrent ticket creation allocates unique sequential numbers', async () => {
  const responses = await Promise.all(
    Array.from({ length: 8 }, (_, index) =>
      api(clientAdminA.cookie, 'POST', '/client/support/tickets', {
        subject: `Concurrent ${index}`,
        category: 'GENERAL',
        message: 'Race test',
      }),
    ),
  )
  assert.ok(responses.every((response) => response.status === 201))
  const numbers = responses.map((response) => (response.body.data as ClientTicket).number)
  assert.equal(new Set(numbers).size, numbers.length)
})

test('disabled organizations and users lose support access', async () => {
  const gamma = await createOrg('Gamma Labs', 'gamma-labs')
  const gammaManager = await staff('support-manager-g@example.com', 'MANAGER', [gamma.id])
  const gammaClient = await client('gamma-admin@example.com', 'Gina Gamma', gamma.id, 'CLIENT_ADMIN')
  const gammaMember = await client('gamma-member@example.com', 'Gus Gamma', gamma.id, 'CLIENT_MEMBER')
  const ticket = await clientTicket(gammaClient)
  const id = await staffTicketId(gammaManager, ticket.number)

  await setClientUserStatus(ctx.pool, gammaMember.id, 'DISABLED')
  assert.equal((await api(gammaMember.cookie, 'GET', '/client/support/tickets')).status, 401)

  await ctx.pool.query(`UPDATE organizations SET status = 'DISABLED' WHERE id = $1`, [gamma.id])
  const clientList = await api(gammaClient.cookie, 'GET', '/client/support/tickets')
  assert.ok([401, 403].includes(clientList.status), String(clientList.status))
  assert.equal((await api(gammaManager.cookie, 'GET', `/staff/support/tickets/${id}`)).status, 404)
  assert.equal((await api(gammaManager.cookie, 'POST', `/staff/support/tickets/${id}/messages`, { body: 'x' })).status, 404)
  const staffList = await api(gammaManager.cookie, 'GET', '/staff/support/tickets')
  assert.equal((staffList.body.meta as Body).total, 0)
})

test('cross-origin mutations are rejected before any write', async () => {
  const response = await json(ctx.app, {
    method: 'POST',
    path: '/api/v1/client/support/tickets',
    body: { subject: 'CSRF', category: 'GENERAL', message: 'x' },
    cookie: clientAdminA.cookie,
    headers: { Origin: 'https://evil.example' },
  })
  assert.equal(response.status, 403)
  const rows = await ctx.pool.query(`SELECT 1 FROM support_tickets WHERE subject = 'CSRF'`)
  assert.equal(rows.rowCount, 0)
})

test('existing client conversations remain separate and intact', async () => {
  const conversations = await api(clientAdminA.cookie, 'GET', '/client/messages/conversations')
  assert.equal(conversations.status, 200)
  const tickets = await ctx.pool.query('SELECT count(*)::int AS n FROM support_tickets')
  assert.ok(tickets.rows[0].n > 0)
  const leaked = await ctx.pool.query(`SELECT count(*)::int AS n FROM client_conversations`)
  assert.equal(leaked.rows[0].n, 0, 'support tickets never create client conversations')
})
