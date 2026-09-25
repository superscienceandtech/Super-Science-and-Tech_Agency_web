import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { loadConfig } from '../src/config/env.ts'
import { setStaffUserStatus } from '../src/auth/staffUserRepository.ts'
import {
  TEST_SESSION_SECRET,
  TEST_STAFF_PASSWORD,
  cookieFrom,
  createStaffWithRole,
  createTestApp,
  inquiryBody,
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

type RecordId = { id: string; organizationId?: string | null }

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

async function createOrg(name: string, slug?: string) {
  const response = await json(ctx.app, {
    method: 'POST',
    path: '/api/v1/organizations',
    body: slug ? { name, slug } : { name },
  })
  assert.equal(response.status, 201)
  return response.body.data as { id: string; name: string; slug: string; status: string }
}

async function assignOrg(staffUserId: string, organizationId: string, cookie?: string) {
  const response = await json(ctx.app, {
    method: 'POST',
    path: `/api/v1/staff/users/${staffUserId}/organizations`,
    body: { organizationId },
    cookie,
  })
  assert.equal(response.status, 204)
}

async function createLead(cookie: string, body: Record<string, unknown>) {
  const response = await json(ctx.app, {
    method: 'POST',
    path: '/api/v1/leads',
    body: { name: 'Lead', email: 'lead@example.com', summary: 'Need work.', ...body },
    cookie,
  })
  return response
}

const orgA = await createOrg('Organization A', 'org-a')
const orgB = await createOrg('Organization B', 'org-b')

const salesA = await createStaffWithRole(ctx.pool, env, {
  email: 'sales-a@example.com',
  password: TEST_STAFF_PASSWORD,
  displayName: 'Sales A',
  role: 'SALES',
})
const salesB = await createStaffWithRole(ctx.pool, env, {
  email: 'sales-b@example.com',
  password: TEST_STAFF_PASSWORD,
  displayName: 'Sales B',
  role: 'SALES',
})
const salesBoth = await createStaffWithRole(ctx.pool, env, {
  email: 'sales-both@example.com',
  password: TEST_STAFF_PASSWORD,
  displayName: 'Sales Both',
  role: 'SALES',
})
const viewerA = await createStaffWithRole(ctx.pool, env, {
  email: 'viewer-a@example.com',
  password: TEST_STAFF_PASSWORD,
  displayName: 'Viewer A',
  role: 'VIEWER',
})
const staffA = await createStaffWithRole(ctx.pool, env, {
  email: 'note-a@example.com',
  password: TEST_STAFF_PASSWORD,
  displayName: 'Staff A',
  role: 'STAFF',
})
const managerA = await createStaffWithRole(ctx.pool, env, {
  email: 'manager-a@example.com',
  password: TEST_STAFF_PASSWORD,
  displayName: 'Manager A',
  role: 'MANAGER',
})

await assignOrg(salesA.id, orgA.id)
await assignOrg(salesB.id, orgB.id)
await assignOrg(salesBoth.id, orgA.id)
await assignOrg(salesBoth.id, orgB.id)
await assignOrg(viewerA.id, orgA.id)
await assignOrg(staffA.id, orgA.id)
await assignOrg(managerA.id, orgA.id)

const cookieA = await login('sales-a@example.com')
const cookieB = await login('sales-b@example.com')
const cookieBoth = await login('sales-both@example.com')
const cookieViewer = await login('viewer-a@example.com')
const cookieStaff = await login('note-a@example.com')
const cookieManager = await login('manager-a@example.com')

const companyA = await json(ctx.app, {
  method: 'POST',
  path: '/api/v1/companies',
  body: { name: 'Company A' },
  cookie: cookieA,
})
const companyB = await json(ctx.app, {
  method: 'POST',
  path: '/api/v1/companies',
  body: { name: 'Company B' },
  cookie: cookieB,
})
assert.equal(companyA.status, 201)
assert.equal(companyB.status, 201)
const companyAId = (companyA.body.data as RecordId).id
const companyBId = (companyB.body.data as RecordId).id
assert.equal((companyA.body.data as RecordId).organizationId, orgA.id)
assert.equal((companyB.body.data as RecordId).organizationId, orgB.id)

const contactA = await json(ctx.app, {
  method: 'POST',
  path: '/api/v1/contacts',
  body: { firstName: 'Ann', email: 'shared@example.com', companyId: companyAId },
  cookie: cookieA,
})
const contactB = await json(ctx.app, {
  method: 'POST',
  path: '/api/v1/contacts',
  body: { firstName: 'Bea', email: 'shared@example.com', companyId: companyBId },
  cookie: cookieB,
})
assert.equal(contactA.status, 201)
assert.equal(contactB.status, 201)
const contactAId = (contactA.body.data as RecordId).id
const contactBId = (contactB.body.data as RecordId).id

const leadA = await createLead(cookieA, {
  name: 'Lead A',
  email: 'leada@example.com',
  summary: 'Org A work',
  companyId: companyAId,
  contactId: contactAId,
})
const leadB = await createLead(cookieB, {
  name: 'Lead B',
  email: 'leadb@example.com',
  summary: 'Org B work',
  companyId: companyBId,
  contactId: contactBId,
})
assert.equal(leadA.status, 201)
assert.equal(leadB.status, 201)
const leadAId = (leadA.body.data as RecordId).id
const leadBId = (leadB.body.data as RecordId).id
assert.equal((leadA.body.data as RecordId).organizationId, orgA.id)
assert.equal((leadB.body.data as RecordId).organizationId, orgB.id)

const unassigned = await json(ctx.app, {
  method: 'POST',
  path: '/api/v1/leads',
  body: { name: 'Intake', email: 'intake@example.com', summary: 'Unassigned pool' },
})
assert.equal(unassigned.status, 201)
const unassignedId = (unassigned.body.data as RecordId).id
assert.equal((unassigned.body.data as RecordId).organizationId, null)

function ids(body: Record<string, unknown>) {
  return ((body.data as RecordId[]) ?? []).map((row) => row.id)
}

test('organization setup, slug, and relationships are valid', async () => {
  const listed = await json(ctx.app, { path: '/api/v1/organizations' })
  assert.equal(listed.status, 200)
  const slugs = ((listed.body.data as { slug: string }[]) ?? []).map((row) => row.slug)
  assert.ok(slugs.includes('org-a'))
  assert.ok(slugs.includes('org-b'))
  const duplicate = await json(ctx.app, {
    method: 'POST',
    path: '/api/v1/organizations',
    body: { name: 'Organization A Copy', slug: 'org-a' },
  })
  assert.equal(duplicate.status, 400)
  const assignedAgain = await json(ctx.app, {
    method: 'POST',
    path: `/api/v1/staff/users/${salesA.id}/organizations`,
    body: { organizationId: orgA.id },
  })
  assert.equal(assignedAgain.status, 400)
})

test('staff organization scope is membership-based, not ADMIN-global', async () => {
  const listA = await json(ctx.app, { path: '/api/v1/leads', cookie: cookieA })
  const listB = await json(ctx.app, { path: '/api/v1/leads', cookie: cookieB })
  const listBoth = await json(ctx.app, { path: '/api/v1/leads', cookie: cookieBoth })
  const listAdmin = await json(ctx.app, { path: '/api/v1/leads' })
  assert.ok(ids(listA.body).includes(leadAId))
  assert.equal(ids(listA.body).includes(leadBId), false)
  assert.ok(ids(listA.body).includes(unassignedId))
  assert.ok(ids(listB.body).includes(leadBId))
  assert.equal(ids(listB.body).includes(leadAId), false)
  assert.ok(ids(listBoth.body).includes(leadAId))
  assert.ok(ids(listBoth.body).includes(leadBId))
  assert.equal(ids(listAdmin.body).includes(leadAId), false)
  assert.equal(ids(listAdmin.body).includes(leadBId), false)
  assert.ok(ids(listAdmin.body).includes(unassignedId))
})

test('cross-organization CRM reads are denied as 404', async () => {
  const lead = await json(ctx.app, { path: `/api/v1/leads/${leadBId}`, cookie: cookieA })
  assert.equal(lead.status, 404)
  const companies = await json(ctx.app, { path: '/api/v1/companies', cookie: cookieA })
  assert.ok(ids(companies.body).includes(companyAId))
  assert.equal(ids(companies.body).includes(companyBId), false)
  const contacts = await json(ctx.app, { path: '/api/v1/contacts', cookie: cookieA })
  assert.ok(ids(contacts.body).includes(contactAId))
  assert.equal(ids(contacts.body).includes(contactBId), false)
  const activities = await json(ctx.app, { path: `/api/v1/leads/${leadBId}/activities`, cookie: cookieA })
  assert.equal(activities.status, 404)
})

test('cross-organization CRM writes and reference injection are denied', async () => {
  const patch = await json(ctx.app, {
    method: 'PATCH',
    path: `/api/v1/leads/${leadBId}`,
    body: { status: 'CONTACTED' },
    cookie: cookieA,
  })
  assert.equal(patch.status, 404)
  const activity = await json(ctx.app, {
    method: 'POST',
    path: `/api/v1/leads/${leadBId}/activities`,
    body: { type: 'NOTE', description: 'Cross-tenant note' },
    cookie: cookieA,
  })
  assert.equal(activity.status, 404)
  const spoof = await createLead(cookieA, {
    email: 'spoof@example.com',
    organizationId: orgB.id,
    summary: 'Injected org',
  })
  assert.equal(spoof.status, 400)
  const foreignCompany = await createLead(cookieA, {
    email: 'foreign-company@example.com',
    companyId: companyBId,
    summary: 'Foreign company',
  })
  assert.equal(foreignCompany.status, 400)
  const foreignContact = await createLead(cookieA, {
    email: 'foreign-contact@example.com',
    contactId: contactBId,
    summary: 'Foreign contact',
  })
  assert.equal(foreignContact.status, 400)
  const queryBypass = await json(ctx.app, {
    path: `/api/v1/leads?organizationId=${orgB.id}`,
    cookie: cookieA,
  })
  assert.equal(queryBypass.status, 200)
  assert.equal(ids(queryBypass.body).includes(leadBId), false)
})

test('multi-organization staff must select an organization on create', async () => {
  const missing = await createLead(cookieBoth, { email: 'both-missing@example.com', summary: 'Need an org' })
  assert.equal(missing.status, 400)
  const selected = await createLead(cookieBoth, {
    email: 'both-selected@example.com',
    organizationId: orgB.id,
    summary: 'Explicit B',
  })
  assert.equal(selected.status, 201)
  assert.equal((selected.body.data as RecordId).organizationId, orgB.id)
})

test('public project inquiry stays public and unassigned', async () => {
  const inquiry = await json(ctx.app, {
    method: 'POST',
    path: '/api/v1/project-inquiries',
    cookie: '',
    body: inquiryBody({ email: 'public-owner@example.com' }),
  })
  assert.equal(inquiry.status, 201)
  const spoof = await json(ctx.app, {
    method: 'POST',
    path: '/api/v1/project-inquiries',
    cookie: '',
    body: inquiryBody({ email: 'public-spoof@example.com', organizationId: orgA.id }),
  })
  assert.equal(spoof.status, 400)
  const reuseTenantEmail = await json(ctx.app, {
    method: 'POST',
    path: '/api/v1/project-inquiries',
    cookie: '',
    body: inquiryBody({ email: 'shared@example.com', company: 'Public Co' }),
  })
  assert.equal(reuseTenantEmail.status, 201)
  const listed = await json(ctx.app, { path: '/api/v1/leads' })
  const publicLead = ((listed.body.data as RecordId[]) ?? []).find((row) => row.id && (row as { email?: string }).email === 'shared@example.com')
  const leads = await ctx.pool.query<{ id: string; organization_id: string | null; email: string }>(
    `SELECT id, organization_id, email FROM leads WHERE email IN ('public-owner@example.com', 'shared@example.com')`,
  )
  assert.ok(leads.rows.every((row) => row.organization_id === null))
  assert.ok(publicLead === undefined || publicLead.organizationId === null)
})

test('P5C RBAC remains intact inside authorized scope', async () => {
  const viewerWrite = await createLead(cookieViewer, { email: 'viewer-write@example.com', summary: 'Nope' })
  assert.equal(viewerWrite.status, 403)
  const viewerRead = await json(ctx.app, { path: `/api/v1/leads/${leadAId}`, cookie: cookieViewer })
  assert.equal(viewerRead.status, 200)
  const staffWrite = await json(ctx.app, {
    method: 'PATCH',
    path: `/api/v1/leads/${leadAId}`,
    body: { status: 'QUALIFIED' },
    cookie: cookieStaff,
  })
  assert.equal(staffWrite.status, 403)
  const staffNote = await json(ctx.app, {
    method: 'POST',
    path: `/api/v1/leads/${leadAId}/activities`,
    body: { type: 'NOTE', description: 'Scoped note' },
    cookie: cookieStaff,
  })
  assert.equal(staffNote.status, 201)
  const managerWrite = await json(ctx.app, {
    method: 'PATCH',
    path: `/api/v1/leads/${leadAId}`,
    body: { qualificationNotes: 'Manager note' },
    cookie: cookieManager,
  })
  assert.equal(managerWrite.status, 200)
  const managerAssign = await json(ctx.app, {
    method: 'POST',
    path: `/api/v1/staff/users/${salesA.id}/organizations`,
    body: { organizationId: orgB.id },
    cookie: cookieManager,
  })
  assert.equal(managerAssign.status, 403)
  const managerOrgs = await json(ctx.app, { path: '/api/v1/organizations', cookie: cookieManager })
  assert.equal(managerOrgs.status, 403)
  const salesCreate = await createLead(cookieA, { email: 'sales-create@example.com', summary: 'Sales still writes' })
  assert.equal(salesCreate.status, 201)
})

test('IDOR, disabled staff, and unauthenticated access fail safely', async () => {
  const idor = await json(ctx.app, { path: `/api/v1/leads/${leadBId}`, cookie: cookieA })
  assert.equal(idor.status, 404)
  const unauthenticated = await json(ctx.app, { path: `/api/v1/leads/${leadAId}`, cookie: '' })
  assert.equal(unauthenticated.status, 401)
  const disabled = await createStaffWithRole(ctx.pool, env, {
    email: 'disabled-owner@example.com',
    password: TEST_STAFF_PASSWORD,
    displayName: 'Disabled Owner',
    role: 'SALES',
  })
  await assignOrg(disabled.id, orgA.id)
  const cookie = await login('disabled-owner@example.com')
  await setStaffUserStatus(ctx.pool, disabled.id, 'DISABLED')
  const blocked = await json(ctx.app, { path: '/api/v1/leads', cookie })
  assert.equal(blocked.status, 401)
})

test('GET /auth/me exposes only safe organization metadata', async () => {
  const me = await json(ctx.app, { path: '/api/v1/auth/me', cookie: cookieA })
  assert.equal(me.status, 200)
  const data = me.body.data as {
    organizations: Array<{ id: string; name: string; slug: string; status?: string }>
    passwordHash?: string
  }
  assert.deepEqual(
    data.organizations.map((organization) => organization.id),
    [orgA.id],
  )
  assert.equal(data.organizations[0]?.name, 'Organization A')
  assert.equal(data.organizations[0]?.slug, 'org-a')
  assert.equal(data.organizations[0]?.status, undefined)
  assert.equal(data.passwordHash, undefined)
  assert.equal(JSON.stringify(me.body).includes(TEST_SESSION_SECRET), false)
})

test('staff management routes remain available', async () => {
  const users = await json(ctx.app, { path: '/api/v1/staff/users' })
  assert.equal(users.status, 200)
  const detail = await json(ctx.app, { path: `/api/v1/staff/users/${salesA.id}` })
  assert.equal(detail.status, 200)
  const removed = await json(ctx.app, {
    method: 'DELETE',
    path: `/api/v1/staff/users/${salesA.id}/organizations/${orgA.id}`,
  })
  assert.equal(removed.status, 204)
  const afterRemoval = await json(ctx.app, { path: `/api/v1/leads/${leadAId}`, cookie: cookieA })
  assert.equal(afterRemoval.status, 404)
  await assignOrg(salesA.id, orgA.id)
  const restored = await json(ctx.app, { path: `/api/v1/leads/${leadAId}`, cookie: cookieA })
  assert.equal(restored.status, 200)
})

test('staff routes including organizations stay unavailable when disabled', async () => {
  const isolated = await createTestApp({ STAFF_ROUTES_ENABLED: 'false' }, { reset: false })
  try {
    const organizations = await json(isolated.app, { path: '/api/v1/organizations' })
    assert.equal(organizations.status, 404)
  } finally {
    await isolated.pool.end()
  }
})

test('disabled organizations are excluded from staff scope', async () => {
  await ctx.pool.query(`UPDATE organizations SET status = 'DISABLED' WHERE id = $1`, [orgB.id])
  const list = await json(ctx.app, { path: '/api/v1/leads', cookie: cookieB })
  assert.equal(ids(list.body).includes(leadBId), false)
  const me = await json(ctx.app, { path: '/api/v1/auth/me', cookie: cookieB })
  assert.deepEqual((me.body.data as { organizations: Array<{ id: string }> }).organizations, [])
  await ctx.pool.query(`UPDATE organizations SET status = 'ACTIVE' WHERE id = $1`, [orgB.id])
})
