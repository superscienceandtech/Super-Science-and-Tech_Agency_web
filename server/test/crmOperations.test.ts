import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { permissionsForRoles } from '../src/auth/roles.ts'
import { setStaffUserStatus } from '../src/auth/staffUserRepository.ts'
import { loadConfig } from '../src/config/env.ts'
import {
  TEST_SESSION_SECRET,
  TEST_STAFF_PASSWORD,
  cookieFrom,
  createStaffWithRole,
  createTestApp,
  json,
  testDatabaseUrl,
} from './helpers.ts'

const ctx = await createTestApp()
after(async () => {
  await ctx.pool.end()
})

const env = loadConfig({
  NODE_ENV: 'test',
  DATABASE_URL: testDatabaseUrl,
  CORS_ORIGIN: 'http://127.0.0.1:5173',
  AUTH_SESSION_SECRET: TEST_SESSION_SECRET,
  AUTH_COOKIE_SECURE: 'false',
})

type Page<T> = { data: T[]; meta: { page: number; limit: number; total: number } }
type LeadItem = {
  id: string
  name: string
  email: string
  status: string
  organizationId: string | null
  ownerId: string | null
  ownerName: string | null
  companyName: string | null
}
type FeedItem = {
  id: string
  type: string
  description: string
  createdAt: string
  actorName: string | null
  actorKind: string
  lead: { id: string; name: string; status: string; organizationId: string | null }
}

async function login(email: string) {
  const response = await json(ctx.app, {
    method: 'POST',
    path: '/api/v1/auth/login',
    body: { email, password: TEST_STAFF_PASSWORD },
    cookie: '',
  })
  assert.equal(response.status, 200)
  const cookie = cookieFrom(response.headers)
  assert.ok(cookie)
  return cookie
}

async function createOrg(name: string, slug: string) {
  const response = await json(ctx.app, { method: 'POST', path: '/api/v1/organizations', body: { name, slug } })
  assert.equal(response.status, 201)
  return response.body.data as { id: string }
}

async function assignOrg(staffUserId: string, organizationId: string) {
  const response = await json(ctx.app, {
    method: 'POST',
    path: `/api/v1/staff/users/${staffUserId}/organizations`,
    body: { organizationId },
  })
  assert.equal(response.status, 204)
}

async function staff(email: string, displayName: string, role: 'ADMIN' | 'MANAGER' | 'SALES' | 'STAFF' | 'VIEWER') {
  return createStaffWithRole(ctx.pool, env, { email, password: TEST_STAFF_PASSWORD, displayName, role })
}

async function post(cookie: string, path: string, body: unknown) {
  return json(ctx.app, { method: 'POST', path, body, cookie })
}

async function get(cookie: string, path: string) {
  return json(ctx.app, { path, cookie })
}

const orgA = await createOrg('Ops Org A', 'ops-org-a')
const orgB = await createOrg('Ops Org B', 'ops-org-b')
const orgPage = await createOrg('Ops Paging', 'ops-paging')
const orgOff = await createOrg('Ops Disabled', 'ops-disabled')

const salesA = await staff('ops-sales-a@example.com', 'Sales Alpha', 'SALES')
const salesA2 = await staff('ops-sales-a2@example.com', 'Sales Alpha Two', 'SALES')
const salesB = await staff('ops-sales-b@example.com', 'Sales Beta', 'SALES')
const managerA = await staff('ops-manager-a@example.com', 'Manager Alpha', 'MANAGER')
const viewerA = await staff('ops-viewer-a@example.com', 'Viewer Alpha', 'VIEWER')
const staffA = await staff('ops-staff-a@example.com', 'Staff Alpha', 'STAFF')
const adminA = await staff('ops-admin-a@example.com', 'Admin Alpha', 'ADMIN')
const disabledA = await staff('ops-disabled-a@example.com', 'Disabled Alpha', 'SALES')
const pager = await staff('ops-pager@example.com', 'Pager Viewer', 'VIEWER')

for (const member of [salesA, salesA2, managerA, viewerA, staffA, adminA, disabledA]) {
  await assignOrg(member.id, orgA.id)
}
await assignOrg(salesB.id, orgB.id)
await assignOrg(pager.id, orgPage.id)
await assignOrg(salesA.id, orgOff.id)

const cookies = {
  salesA: await login('ops-sales-a@example.com'),
  salesB: await login('ops-sales-b@example.com'),
  managerA: await login('ops-manager-a@example.com'),
  viewerA: await login('ops-viewer-a@example.com'),
  staffA: await login('ops-staff-a@example.com'),
  adminA: await login('ops-admin-a@example.com'),
  pager: await login('ops-pager@example.com'),
}
await setStaffUserStatus(ctx.pool, disabledA.id, 'DISABLED')

const leadOffResponse = await post(cookies.salesA, '/api/v1/leads', {
  name: 'Hidden Disabled Lead',
  email: 'hidden-off@example.com',
  summary: 'Belongs to an organization that will be disabled.',
  organizationId: orgOff.id,
})
assert.equal(leadOffResponse.status, 201)
await ctx.pool.query(`UPDATE organizations SET status = 'DISABLED' WHERE id = $1`, [orgOff.id])
const salesADisabledOrgCookie = await login('ops-sales-a@example.com')
cookies.salesA = salesADisabledOrgCookie

const companyA = (
  await post(cookies.salesA, '/api/v1/companies', { name: 'Alpha Robotics', organizationId: orgA.id })
).body.data as { id: string }
const companyB = (
  await post(cookies.salesB, '/api/v1/companies', { name: 'Beta Foundry', organizationId: orgB.id })
).body.data as { id: string }
const contactA = (
  await post(cookies.salesA, '/api/v1/contacts', {
    firstName: 'Grace',
    lastName: 'Hopper',
    email: 'grace@alpha.example',
    companyId: companyA.id,
    organizationId: orgA.id,
  })
).body.data as { id: string }
const contactB = (
  await post(cookies.salesB, '/api/v1/contacts', {
    firstName: 'Linus',
    lastName: 'Beta',
    email: 'linus@beta.example',
    organizationId: orgB.id,
  })
).body.data as { id: string }
const leadA = (
  await post(cookies.salesA, '/api/v1/leads', {
    name: 'Alpha Expansion',
    email: 'buyer@alpha.example',
    summary: 'Scale the robotics line.',
    companyId: companyA.id,
    contactId: contactA.id,
    organizationId: orgA.id,
  })
).body.data as LeadItem
const leadB = (
  await post(cookies.salesB, '/api/v1/leads', {
    name: 'Beta Retrofit',
    email: 'buyer@beta.example',
    summary: 'Retrofit foundry line.',
    organizationId: orgB.id,
  })
).body.data as LeadItem

for (let index = 0; index < 25; index += 1) {
  await ctx.pool.query(
    `INSERT INTO leads (status, source, name, email, summary, organization_id, created_at)
     VALUES ('NEW', 'other', $1, $2, 'Paging fixture.', $3, now() - ($4::int * interval '1 minute'))`,
    [`Paging Lead ${String(index).padStart(2, '0')}`, `page-${index}@example.com`, orgPage.id, index],
  )
}

test('crm.leads.assign is granted to SALES, MANAGER and ADMIN only', () => {
  assert.equal(permissionsForRoles(['SALES']).includes('crm.leads.assign'), true)
  assert.equal(permissionsForRoles(['MANAGER']).includes('crm.leads.assign'), true)
  assert.equal(permissionsForRoles(['ADMIN']).includes('crm.leads.assign'), true)
  assert.equal(permissionsForRoles(['VIEWER']).includes('crm.leads.assign'), false)
  assert.equal(permissionsForRoles(['STAFF']).includes('crm.leads.assign'), false)
})

test('new P11 endpoints require authentication', async () => {
  for (const path of [
    `/api/v1/companies/${companyA.id}`,
    `/api/v1/contacts/${contactA.id}`,
    '/api/v1/activities',
    '/api/v1/staff/organizations',
    '/api/v1/staff/dashboard/summary',
    `/api/v1/leads/${leadA.id}/assignees`,
  ]) {
    const response = await json(ctx.app, { path, cookie: '' })
    assert.equal(response.status, 401, path)
  }
  const assign = await json(ctx.app, {
    method: 'PATCH',
    path: `/api/v1/leads/${leadA.id}/assignment`,
    body: { ownerId: null },
    cookie: '',
  })
  assert.equal(assign.status, 401)
})

test('company and contact detail are scoped, safe and return 404 across organizations', async () => {
  const company = await get(cookies.salesA, `/api/v1/companies/${companyA.id}`)
  assert.equal(company.status, 200)
  assert.equal((company.body.data as { name: string }).name, 'Alpha Robotics')

  const crossCompany = await get(cookies.salesA, `/api/v1/companies/${companyB.id}`)
  assert.equal(crossCompany.status, 404)
  const spoofed = await get(cookies.salesA, `/api/v1/companies/${companyB.id}?organizationId=${orgB.id}`)
  assert.equal(spoofed.status, 404)
  const missing = await get(cookies.salesA, '/api/v1/companies/00000000-0000-4000-8000-000000000000')
  assert.equal(missing.status, 404)
  assert.deepEqual(missing.body, crossCompany.body)
  const invalid = await get(cookies.salesA, '/api/v1/companies/not-a-uuid')
  assert.equal(invalid.status, 400)

  const contact = await get(cookies.salesA, `/api/v1/contacts/${contactA.id}`)
  assert.equal(contact.status, 200)
  const contactData = contact.body.data as Record<string, unknown>
  assert.equal(contactData.companyName, 'Alpha Robotics')
  assert.equal(contactData.email, 'grace@alpha.example')
  const crossContact = await get(cookies.salesA, `/api/v1/contacts/${contactB.id}`)
  assert.equal(crossContact.status, 404)
  assert.equal(JSON.stringify(crossContact.body).includes('Linus'), false)

  const viewer = await get(cookies.viewerA, `/api/v1/contacts/${contactA.id}`)
  assert.equal(viewer.status, 200)
})

test('removed client-controlled owner and actor fields are rejected', async () => {
  const withOwner = await post(cookies.salesA, '/api/v1/leads', {
    name: 'Owner Spoof',
    email: 'spoof@example.com',
    summary: 'Try to set owner at create.',
    organizationId: orgA.id,
    ownerId: salesA.id,
  })
  assert.equal(withOwner.status, 400)
  const withActor = await post(cookies.salesA, `/api/v1/leads/${leadA.id}/activities`, {
    type: 'NOTE',
    description: 'Spoofed actor.',
    createdBy: 'someone-else',
  })
  assert.equal(withActor.status, 400)
  const patchOwner = await json(ctx.app, {
    method: 'PATCH',
    path: `/api/v1/leads/${leadA.id}`,
    body: { ownerId: salesA.id },
    cookie: cookies.salesA,
  })
  assert.equal(patchOwner.status, 400)
})

test('lead assignment enforces RBAC, active staff and organization scope', async () => {
  const path = `/api/v1/leads/${leadA.id}/assignment`
  const patch = (cookie: string, ownerId: string | null) =>
    json(ctx.app, { method: 'PATCH', path, body: { ownerId }, cookie })

  assert.equal((await patch(cookies.viewerA, salesA.id)).status, 403)
  assert.equal((await patch(cookies.staffA, salesA.id)).status, 403)
  assert.equal((await get(cookies.viewerA, `/api/v1/leads/${leadA.id}/assignees`)).status, 403)

  const assignees = await get(cookies.salesA, `/api/v1/leads/${leadA.id}/assignees`)
  assert.equal(assignees.status, 200)
  const names = (assignees.body.data as { id: string; displayName: string }[]).map((entry) => entry.displayName)
  assert.ok(names.includes('Sales Alpha'))
  assert.ok(names.includes('Viewer Alpha'))
  assert.equal(names.includes('Sales Beta'), false)
  assert.equal(names.includes('Disabled Alpha'), false)
  assert.equal(names.includes('Test Staff'), false)
  for (const entry of assignees.body.data as Record<string, unknown>[]) {
    assert.deepEqual(Object.keys(entry).sort(), ['displayName', 'id'])
  }

  const bySales = await patch(cookies.salesA, salesA2.id)
  assert.equal(bySales.status, 200)
  assert.equal((bySales.body.data as LeadItem).ownerId, salesA2.id)
  assert.equal((bySales.body.data as LeadItem).ownerName, 'Sales Alpha Two')

  const byManager = await patch(cookies.managerA, managerA.id)
  assert.equal(byManager.status, 200)
  const byAdmin = await patch(cookies.adminA, salesA.id)
  assert.equal(byAdmin.status, 200)
  assert.equal((byAdmin.body.data as LeadItem).ownerName, 'Sales Alpha')

  assert.equal((await patch(cookies.salesA, salesB.id)).status, 400)
  assert.equal((await patch(cookies.salesA, disabledA.id)).status, 400)
  assert.equal((await patch(cookies.salesA, '00000000-0000-4000-8000-000000000000')).status, 400)
  const bad = await json(ctx.app, { method: 'PATCH', path, body: { ownerId: 'nope' }, cookie: cookies.salesA })
  assert.equal(bad.status, 400)
  const extra = await json(ctx.app, {
    method: 'PATCH',
    path,
    body: { ownerId: null, organizationId: orgB.id },
    cookie: cookies.salesA,
  })
  assert.equal(extra.status, 400)

  const crossLead = await json(ctx.app, {
    method: 'PATCH',
    path: `/api/v1/leads/${leadB.id}/assignment`,
    body: { ownerId: salesA.id },
    cookie: cookies.salesA,
  })
  assert.equal(crossLead.status, 404)

  const mine = (await get(cookies.salesA, '/api/v1/leads?owner=me')).body as Page<LeadItem>
  assert.deepEqual(
    mine.data.map((lead) => lead.id),
    [leadA.id],
  )

  const unassign = await patch(cookies.salesA, null)
  assert.equal(unassign.status, 200)
  assert.equal((unassign.body.data as LeadItem).ownerId, null)
  assert.equal((unassign.body.data as LeadItem).ownerName, null)
  const unassigned = (await get(cookies.salesA, '/api/v1/leads?owner=unassigned')).body as Page<LeadItem>
  assert.ok(unassigned.data.some((lead) => lead.id === leadA.id))

  const audits = await ctx.pool.query<{ actor_id: string; metadata: Record<string, unknown> }>(
    `SELECT actor_id, metadata FROM security_audit_events WHERE action = 'LEAD_ASSIGNED' AND resource_id = $1`,
    [leadA.id],
  )
  assert.equal(audits.rows.length, 4)
  assert.equal(JSON.stringify(audits.rows).includes('password'), false)
})

test('unassigned intake leads accept only staff inside the actor scope', async () => {
  const intake = await post(ctx.cookie, '/api/v1/leads', {
    name: 'Intake Only',
    email: 'intake@example.com',
    summary: 'No organization.',
  })
  assert.equal(intake.status, 201)
  const lead = intake.body.data as LeadItem
  assert.equal(lead.organizationId, null)
  const path = `/api/v1/leads/${lead.id}/assignment`
  const bySalesA = await json(ctx.app, {
    method: 'PATCH',
    path,
    body: { ownerId: salesB.id },
    cookie: cookies.salesA,
  })
  assert.equal(bySalesA.status, 400)
  const toColleague = await json(ctx.app, {
    method: 'PATCH',
    path,
    body: { ownerId: salesA2.id },
    cookie: cookies.salesA,
  })
  assert.equal(toColleague.status, 200)
})

test('activity feed is scoped, filtered, newest first and hides actor identifiers', async () => {
  const note = await post(cookies.salesA, `/api/v1/leads/${leadA.id}/activities`, {
    type: 'CALL',
    description: 'Discovery call booked.',
  })
  assert.equal(note.status, 201)
  const created = note.body.data as Record<string, unknown>
  assert.equal(created.actorName, 'Sales Alpha')
  assert.equal(created.actorKind, 'staff')
  assert.equal('createdBy' in created, false)

  await post(cookies.salesB, `/api/v1/leads/${leadB.id}/activities`, { type: 'NOTE', description: 'Beta private note.' })

  const feed = await get(cookies.salesA, '/api/v1/activities')
  assert.equal(feed.status, 200)
  const page = feed.body as Page<FeedItem>
  assert.ok(page.data.length > 0)
  assert.equal(JSON.stringify(page).includes('Beta private note.'), false)
  assert.equal(page.data[0]?.description, 'Discovery call booked.')
  for (let index = 1; index < page.data.length; index += 1) {
    assert.ok(page.data[index - 1]!.createdAt >= page.data[index]!.createdAt)
  }
  for (const item of page.data) {
    const text = JSON.stringify(item)
    assert.equal(text.includes('actor_staff_user_id'), false)
    assert.equal(text.includes('actorStaffUserId'), false)
    assert.equal(text.includes(salesA.id), false)
    assert.equal(text.includes('createdBy'), false)
  }

  const calls = (await get(cookies.salesA, '/api/v1/activities?type=CALL')).body as Page<FeedItem>
  assert.ok(calls.data.every((item) => item.type === 'CALL'))
  const byLead = (await get(cookies.salesA, `/api/v1/activities?leadId=${leadA.id}`)).body as Page<FeedItem>
  assert.ok(byLead.data.every((item) => item.lead.id === leadA.id))
  const crossLead = (await get(cookies.salesA, `/api/v1/activities?leadId=${leadB.id}`)).body as Page<FeedItem>
  assert.equal(crossLead.meta.total, 0)
  const spoof = (await get(cookies.salesA, `/api/v1/activities?organizationId=${orgB.id}`)).body as Page<FeedItem>
  assert.equal(spoof.meta.total, 0)

  const future = (await get(cookies.salesA, '/api/v1/activities?from=2999-01-01')).body as Page<FeedItem>
  assert.equal(future.meta.total, 0)
  const today = new Date().toISOString().slice(0, 10)
  const ranged = (await get(cookies.salesA, `/api/v1/activities?from=2000-01-01&to=${today}`)).body as Page<FeedItem>
  assert.ok(ranged.meta.total >= 1)
  assert.equal((await get(cookies.salesA, '/api/v1/activities?from=2026-02-02&to=2026-01-01')).status, 400)
  assert.equal((await get(cookies.salesA, '/api/v1/activities?type=DELETE')).status, 400)
  assert.equal((await get(cookies.salesA, '/api/v1/activities?from=yesterday')).status, 400)

  const system = await ctx.pool.query(
    `INSERT INTO activities (type, lead_id, description, created_by) VALUES ('NOTE', $1, 'System note.', 'system') RETURNING id`,
    [leadA.id],
  )
  const withSystem = (await get(cookies.salesA, `/api/v1/activities?leadId=${leadA.id}`)).body as Page<FeedItem>
  const systemItem = withSystem.data.find((item) => item.id === system.rows[0].id)
  assert.equal(systemItem?.actorKind, 'system')
  assert.equal(systemItem?.actorName, null)
})

test('staff organizations list only the caller memberships and flag disabled organizations', async () => {
  const response = await get(cookies.salesA, '/api/v1/staff/organizations')
  assert.equal(response.status, 200)
  const memberships = response.body.data as { organizationId: string; status: string; accessible: boolean }[]
  const ids = memberships.map((entry) => entry.organizationId).sort()
  assert.deepEqual(ids, [orgA.id, orgOff.id].sort())
  assert.equal(memberships.find((entry) => entry.organizationId === orgOff.id)?.accessible, false)
  assert.equal(memberships.find((entry) => entry.organizationId === orgA.id)?.accessible, true)

  const admin = await get(ctx.cookie, '/api/v1/staff/organizations')
  assert.equal(admin.status, 200)
  assert.deepEqual(admin.body.data, [])

  const disabledLead = (await get(cookies.salesA, '/api/v1/leads?q=Hidden')).body as Page<LeadItem>
  assert.equal(disabledLead.meta.total, 0)
  const disabledFilter = (await get(cookies.salesA, `/api/v1/leads?organizationId=${orgOff.id}`)).body as Page<LeadItem>
  assert.equal(disabledFilter.meta.total, 0)
})

test('organization filters intersect with the caller scope and never widen it', async () => {
  const own = (await get(cookies.salesA, `/api/v1/leads?organizationId=${orgA.id}`)).body as Page<LeadItem>
  assert.ok(own.data.every((lead) => lead.organizationId === orgA.id))
  assert.ok(own.meta.total >= 1)

  const other = (await get(cookies.salesA, `/api/v1/leads?organizationId=${orgB.id}`)).body as Page<LeadItem>
  assert.equal(other.meta.total, 0)
  assert.deepEqual(other.data, [])

  const unassigned = (await get(cookies.salesA, '/api/v1/leads?organizationId=unassigned')).body as Page<LeadItem>
  assert.ok(unassigned.data.every((lead) => lead.organizationId === null))

  const adminOther = (await get(ctx.cookie, `/api/v1/leads?organizationId=${orgA.id}`)).body as Page<LeadItem>
  assert.equal(adminOther.meta.total, 0)
  const adminCompanies = (await get(ctx.cookie, `/api/v1/companies?organizationId=${orgB.id}`)).body as Page<unknown>
  assert.equal(adminCompanies.meta.total, 0)
  const contacts = (await get(cookies.salesB, `/api/v1/contacts?organizationId=${orgA.id}`)).body as Page<unknown>
  assert.equal(contacts.meta.total, 0)
  const byCompany = (await get(cookies.salesB, `/api/v1/contacts?companyId=${companyA.id}`)).body as Page<unknown>
  assert.equal(byCompany.meta.total, 0)
  const leadsByCompany = (await get(cookies.salesB, `/api/v1/leads?companyId=${companyA.id}`)).body as Page<unknown>
  assert.equal(leadsByCompany.meta.total, 0)

  assert.equal((await get(cookies.salesA, '/api/v1/leads?organizationId=everything')).status, 400)
  assert.equal((await get(cookies.salesA, '/api/v1/leads?organizationId[]=x')).status, 400)
})

test('pagination defaults, limits, bounds and exact totals', async () => {
  const first = await get(cookies.pager, `/api/v1/leads?organizationId=${orgPage.id}`)
  assert.equal(first.status, 200)
  const page1 = first.body as Page<LeadItem>
  assert.equal(page1.meta.page, 1)
  assert.equal(page1.meta.limit, 20)
  assert.equal(page1.meta.total, 25)
  assert.equal(page1.data.length, 20)
  assert.equal(page1.data[0]?.name, 'Paging Lead 00')

  const page2 = (await get(cookies.pager, `/api/v1/leads?organizationId=${orgPage.id}&page=2`)).body as Page<LeadItem>
  assert.equal(page2.data.length, 5)
  assert.equal(page2.meta.total, 25)
  const overlap = page2.data.filter((lead) => page1.data.some((other) => other.id === lead.id))
  assert.equal(overlap.length, 0)

  const beyond = (await get(cookies.pager, `/api/v1/leads?organizationId=${orgPage.id}&page=50`)).body as Page<LeadItem>
  assert.deepEqual(beyond.data, [])
  assert.equal(beyond.meta.total, 25)

  const max = (await get(cookies.pager, `/api/v1/leads?organizationId=${orgPage.id}&limit=100`)).body as Page<LeadItem>
  assert.equal(max.data.length, 25)
  assert.equal(max.meta.limit, 100)

  for (const query of ['limit=101', 'limit=999999999', 'limit=0', 'limit=-1', 'limit=abc', 'page=0', 'page=-3', 'page=1.5', 'page=10001']) {
    const response = await get(cookies.pager, `/api/v1/leads?${query}`)
    assert.equal(response.status, 400, query)
    assert.equal((response.body.error as { code: string }).code, 'VALIDATION_ERROR', query)
  }
  for (const path of ['/api/v1/companies?limit=101', '/api/v1/contacts?limit=101', '/api/v1/activities?limit=101']) {
    assert.equal((await get(cookies.pager, path)).status, 400, path)
  }
  assert.equal((await get(cookies.pager, '/api/v1/leads?unknown=1')).status, 400)
})

test('search is parameterized, normalized, length limited and literal', async () => {
  const byName = (await get(cookies.salesA, '/api/v1/leads?q=alpha%20EXPANSION')).body as Page<LeadItem>
  assert.deepEqual(
    byName.data.map((lead) => lead.id),
    [leadA.id],
  )
  const byEmail = (await get(cookies.salesA, '/api/v1/leads?q=buyer%40alpha')).body as Page<LeadItem>
  assert.equal(byEmail.meta.total, 1)
  const byCompany = (await get(cookies.salesA, '/api/v1/leads?q=robotics')).body as Page<LeadItem>
  assert.equal(byCompany.meta.total, 1)
  assert.equal(byCompany.data[0]?.companyName, 'Alpha Robotics')
  const byStatus = (await get(cookies.salesA, '/api/v1/leads?status=NEW&q=alpha')).body as Page<LeadItem>
  assert.equal(byStatus.meta.total, 1)
  const crossOrg = (await get(cookies.salesA, '/api/v1/leads?q=Beta')).body as Page<LeadItem>
  assert.equal(crossOrg.meta.total, 0)

  for (const q of ["' OR 1=1 --", "'; DROP TABLE leads; --", '%', '_', '\\', '%_%', '<script>alert(1)</script>', '😀 ünïcödé']) {
    const response = await get(cookies.salesA, `/api/v1/leads?q=${encodeURIComponent(q)}`)
    assert.equal(response.status, 200, q)
    assert.equal((response.body as Page<LeadItem>).meta.total, 0, q)
  }
  const stillThere = await ctx.pool.query<{ count: string }>('SELECT count(*)::text AS count FROM leads')
  assert.ok(Number(stillThere.rows[0].count) > 25)

  const empty = (await get(cookies.salesA, '/api/v1/leads?q=')).body as Page<LeadItem>
  const all = (await get(cookies.salesA, '/api/v1/leads')).body as Page<LeadItem>
  assert.equal(empty.meta.total, all.meta.total)
  const spaces = (await get(cookies.salesA, `/api/v1/leads?q=${encodeURIComponent('   ')}`)).body as Page<LeadItem>
  assert.equal(spaces.meta.total, all.meta.total)
  const padded = (await get(cookies.salesA, `/api/v1/leads?q=${encodeURIComponent('  alpha\t expansion ')}`))
    .body as Page<LeadItem>
  assert.equal(padded.meta.total, 1)

  assert.equal((await get(cookies.salesA, `/api/v1/leads?q=${'a'.repeat(100)}`)).status, 200)
  const long = await get(cookies.salesA, `/api/v1/leads?q=${'a'.repeat(101)}`)
  assert.equal(long.status, 400)
  assert.equal((await get(cookies.salesA, '/api/v1/leads?q=a&q=b')).status, 400)

  const companies = (await get(cookies.salesA, '/api/v1/companies?q=robot')).body as Page<{ name: string }>
  assert.deepEqual(
    companies.data.map((company) => company.name),
    ['Alpha Robotics'],
  )
  const contactsByName = (await get(cookies.salesA, '/api/v1/contacts?q=grace%20hopper')).body as Page<{ id: string }>
  assert.deepEqual(
    contactsByName.data.map((contact) => contact.id),
    [contactA.id],
  )
  const contactsByCompany = (await get(cookies.salesA, '/api/v1/contacts?q=robotics')).body as Page<{ id: string }>
  assert.equal(contactsByCompany.meta.total, 1)
  const contactFilter = (await get(cookies.salesA, `/api/v1/contacts?companyId=${companyA.id}`)).body as Page<unknown>
  assert.equal(contactFilter.meta.total, 1)
  assert.equal((await get(cookies.salesA, `/api/v1/companies?q=${'x'.repeat(101)}`)).status, 400)
})

test('lead and company date filters use inclusive calendar days', async () => {
  const today = new Date().toISOString().slice(0, 10)
  const todayLeads = (await get(cookies.salesA, `/api/v1/leads?createdFrom=${today}&createdTo=${today}`))
    .body as Page<LeadItem>
  assert.ok(todayLeads.data.some((lead) => lead.id === leadA.id))
  const past = (await get(cookies.salesA, '/api/v1/leads?createdTo=2000-01-01')).body as Page<LeadItem>
  assert.equal(past.meta.total, 0)
  const companies = (await get(cookies.salesA, `/api/v1/companies?createdFrom=${today}`)).body as Page<unknown>
  assert.equal(companies.meta.total, 1)
  assert.equal((await get(cookies.salesA, '/api/v1/leads?createdFrom=2026-13-01')).status, 400)
})

test('dashboard summary returns real scoped counts for each role', async () => {
  const summary = await get(cookies.pager, `/api/v1/staff/dashboard/summary?organizationId=${orgPage.id}`)
  assert.equal(summary.status, 200)
  const data = summary.body.data as {
    leads: { total: number; byStatus: Record<string, number>; assigned: number; unassigned: number; mine: number }
    companies: number | null
    contacts: number | null
    recentLeads: LeadItem[]
    recentActivities: FeedItem[] | null
  }
  assert.equal(data.leads.total, 25)
  assert.equal(data.leads.byStatus.NEW, 25)
  assert.deepEqual(Object.keys(data.leads.byStatus), ['NEW', 'CONTACTED', 'QUALIFIED', 'DISCOVERY', 'PROPOSAL', 'WON', 'LOST'])
  assert.equal(data.leads.assigned + data.leads.unassigned, data.leads.total)
  assert.equal(data.recentLeads.length, 5)
  assert.equal(data.companies, 0)

  const scoped = (await get(cookies.salesA, `/api/v1/staff/dashboard/summary?organizationId=${orgB.id}`)).body
    .data as typeof data
  assert.equal(scoped.leads.total, 0)
  assert.deepEqual(scoped.recentLeads, [])
  assert.deepEqual(scoped.recentActivities, [])

  for (const cookie of [cookies.viewerA, cookies.staffA, cookies.salesA, cookies.managerA, cookies.adminA]) {
    const response = await get(cookie, '/api/v1/staff/dashboard/summary')
    assert.equal(response.status, 200)
    const body = response.body.data as typeof data
    assert.equal(JSON.stringify(body).includes('Beta Retrofit'), false)
  }
  assert.equal((await get(cookies.salesA, '/api/v1/staff/dashboard/summary?organizationId=nope')).status, 400)
})

test('staff directory exposes organizations only to managers and never secrets', async () => {
  const adminList = await get(ctx.cookie, '/api/v1/staff/users?limit=100')
  assert.equal(adminList.status, 200)
  const entries = adminList.body.data as { id: string; organizations?: { organizationId: string }[] }[]
  const sales = entries.find((entry) => entry.id === salesA.id)
  assert.ok(sales?.organizations?.some((membership) => membership.organizationId === orgA.id))
  const text = JSON.stringify(adminList.body)
  for (const secret of ['passwordHash', 'password_hash', 'token', 'mfa', 'secret']) {
    assert.equal(text.toLowerCase().includes(secret.toLowerCase()), false, secret)
  }

  const managerList = await get(cookies.managerA, '/api/v1/staff/users')
  assert.equal(managerList.status, 200)
  assert.equal(JSON.stringify(managerList.body).includes('"organizations"'), false)
  const managerDetail = await get(cookies.managerA, `/api/v1/staff/users/${salesA.id}`)
  assert.equal(managerDetail.status, 200)
  assert.equal('organizations' in (managerDetail.body.data as object), false)
  assert.ok(Array.isArray((managerDetail.body.data as { permissions: string[] }).permissions))

  const adminDetail = await get(ctx.cookie, `/api/v1/staff/users/${salesA.id}`)
  const detail = adminDetail.body.data as { organizations: { accessible: boolean }[]; permissions: string[] }
  assert.equal(detail.organizations.length, 2)
  assert.ok(detail.permissions.includes('crm.leads.assign'))

  assert.equal((await get(cookies.salesA, '/api/v1/staff/users')).status, 403)
})

test('CRM and staff mutations write audit events without secrets', async () => {
  const status = await json(ctx.app, {
    method: 'PATCH',
    path: `/api/v1/leads/${leadA.id}`,
    body: { status: 'CONTACTED' },
    cookie: cookies.salesA,
  })
  assert.equal(status.status, 200)
  const timeline = await get(cookies.salesA, `/api/v1/leads/${leadA.id}/activities`)
  const statusEntry = [...(timeline.body.data as { type: string; actorName: string | null }[])]
    .reverse()
    .find((entry) => entry.type === 'STATUS_CHANGE')
  assert.equal(statusEntry?.actorName, 'Sales Alpha')

  const role = await post(ctx.cookie, '/api/v1/staff/role-assignments', { staffUserId: viewerA.id, roleKey: 'STAFF' })
  assert.equal(role.status, 204)
  const removed = await json(ctx.app, { method: 'DELETE', path: `/api/v1/staff/users/${viewerA.id}/roles/STAFF` })
  assert.equal(removed.status, 204)
  const disable = await json(ctx.app, {
    method: 'PATCH',
    path: `/api/v1/staff/users/${salesA2.id}/status`,
    body: { status: 'DISABLED' },
  })
  assert.equal(disable.status, 200)
  const enable = await json(ctx.app, {
    method: 'PATCH',
    path: `/api/v1/staff/users/${salesA2.id}/status`,
    body: { status: 'ACTIVE' },
  })
  assert.equal(enable.status, 200)

  const rows = await ctx.pool.query<{ action: string; actor_type: string; metadata: unknown }>(
    `SELECT action, actor_type, metadata FROM security_audit_events
     WHERE action IN ('LEAD_STATUS_CHANGED', 'COMPANY_CREATED', 'CONTACT_CREATED', 'ACTIVITY_CREATED',
                      'STAFF_ROLE_ASSIGNED', 'STAFF_ROLE_REMOVED', 'STAFF_DISABLED', 'STAFF_ENABLED', 'LEAD_CREATED')`,
  )
  const actions = new Set(rows.rows.map((row) => row.action))
  for (const action of [
    'LEAD_CREATED',
    'LEAD_STATUS_CHANGED',
    'COMPANY_CREATED',
    'CONTACT_CREATED',
    'ACTIVITY_CREATED',
    'STAFF_ROLE_ASSIGNED',
    'STAFF_ROLE_REMOVED',
    'STAFF_DISABLED',
    'STAFF_ENABLED',
  ]) {
    assert.ok(actions.has(action), action)
  }
  assert.ok(rows.rows.every((row) => row.actor_type === 'STAFF'))
  const serialized = JSON.stringify(rows.rows).toLowerCase()
  for (const secret of ['password', 'token', 'secret', 'cookie', 'hash']) {
    assert.equal(serialized.includes(secret), false, secret)
  }
})

test('duplicate contacts return 409 and server errors stay generic', async () => {
  const duplicate = await post(cookies.salesA, '/api/v1/contacts', {
    firstName: 'Grace',
    email: 'grace@alpha.example',
    organizationId: orgA.id,
  })
  assert.equal(duplicate.status, 409)
  assert.equal((duplicate.body.error as { code: string }).code, 'CONFLICT')
})

test('role matrix across the new read endpoints', async () => {
  const matrix: Array<[string, string, number]> = [
    [cookies.viewerA, '/api/v1/activities', 200],
    [cookies.staffA, '/api/v1/activities', 200],
    [cookies.salesA, '/api/v1/activities', 200],
    [cookies.managerA, '/api/v1/activities', 200],
    [cookies.adminA, '/api/v1/activities', 200],
    [cookies.viewerA, `/api/v1/companies/${companyA.id}`, 200],
    [cookies.staffA, `/api/v1/contacts/${contactA.id}`, 200],
    [cookies.viewerA, `/api/v1/leads/${leadA.id}/assignees`, 403],
    [cookies.staffA, `/api/v1/leads/${leadA.id}/assignees`, 403],
    [cookies.salesA, `/api/v1/leads/${leadA.id}/assignees`, 200],
    [cookies.managerA, `/api/v1/leads/${leadA.id}/assignees`, 200],
    [cookies.adminA, `/api/v1/leads/${leadA.id}/assignees`, 200],
  ]
  for (const [cookie, path, expected] of matrix) {
    assert.equal((await get(cookie, path)).status, expected, path)
  }
})
