import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { resolveStaffGrants } from '../src/auth/authorization.ts'
import { permissionsForRoles } from '../src/auth/roles.ts'
import { findStaffUserByEmail, setStaffUserStatus } from '../src/auth/staffUserRepository.ts'
import { loadConfig } from '../src/config/env.ts'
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

async function login(email: string, password = TEST_STAFF_PASSWORD) {
  const response = await json(ctx.app, {
    method: 'POST',
    path: '/api/v1/auth/login',
    body: { email, password },
    cookie: '',
  })
  assert.equal(response.status, 200)
  const cookie = cookieFrom(response.headers)
  assert.ok(cookie)
  return cookie
}

test('role mapping grants the documented permissions', () => {
  assert.ok(permissionsForRoles(['VIEWER']).includes('crm.leads.read'))
  assert.equal(permissionsForRoles(['VIEWER']).includes('crm.leads.create'), false)
  assert.equal(permissionsForRoles(['STAFF']).includes('crm.activities.create'), true)
  assert.equal(permissionsForRoles(['STAFF']).includes('crm.leads.update'), false)
  assert.equal(permissionsForRoles(['SALES']).includes('crm.leads.update'), true)
  assert.equal(permissionsForRoles(['SALES']).includes('staff.users.manage'), false)
  assert.equal(permissionsForRoles(['MANAGER']).includes('staff.users.read'), true)
  assert.equal(permissionsForRoles(['MANAGER']).includes('staff.users.manage'), false)
  assert.ok(permissionsForRoles(['ADMIN']).includes('staff.users.manage'))
  const union = permissionsForRoles(['VIEWER', 'SALES'])
  assert.ok(union.includes('crm.leads.update'))
  assert.ok(union.includes('crm.leads.read'))
})

test('unauthenticated staff routes remain 401', async () => {
  const leads = await json(ctx.app, { path: '/api/v1/leads', cookie: '' })
  assert.equal(leads.status, 401)
  assert.equal((leads.body.error as { code: string }).code, 'UNAUTHENTICATED')
})

test('ADMIN can use CRM write routes', async () => {
  const created = await json(ctx.app, {
    method: 'POST',
    path: '/api/v1/leads',
    body: { name: 'Admin Lead', email: 'admin-lead@example.com', source: 'other', summary: 'Authorized create' },
  })
  assert.equal(created.status, 201)
  const id = (created.body.data as { id: string }).id
  const patched = await json(ctx.app, {
    method: 'PATCH',
    path: `/api/v1/leads/${id}`,
    body: { status: 'CONTACTED' },
  })
  assert.equal(patched.status, 200)
})

test('VIEWER can read but cannot write', async () => {
  await createStaffWithRole(ctx.pool, env, {
    email: 'viewer@example.com',
    password: TEST_STAFF_PASSWORD,
    displayName: 'Viewer',
    role: 'VIEWER',
  })
  const cookie = await login('viewer@example.com')
  const reads = await json(ctx.app, { path: '/api/v1/leads', cookie })
  assert.equal(reads.status, 200)
  const write = await json(ctx.app, {
    method: 'POST',
    path: '/api/v1/leads',
    cookie,
    body: { name: 'Denied', email: 'denied@example.com', source: 'other', summary: 'Should fail' },
  })
  assert.equal(write.status, 403)
  assert.equal((write.body.error as { code: string }).code, 'FORBIDDEN')
  assert.equal((write.body.error as { message: string }).message.includes('permission'), true)
})

test('STAFF cannot update leads or manage staff', async () => {
  await createStaffWithRole(ctx.pool, env, {
    email: 'ops@example.com',
    password: TEST_STAFF_PASSWORD,
    displayName: 'Ops',
    role: 'STAFF',
  })
  const cookie = await login('ops@example.com')
  const leads = await json(ctx.app, { path: '/api/v1/leads', cookie })
  assert.equal(leads.status, 200)
  const first = (leads.body.data as { id: string }[])[0]
  const patch = await json(ctx.app, {
    method: 'PATCH',
    path: `/api/v1/leads/${first.id}`,
    cookie,
    body: { status: 'QUALIFIED' },
  })
  assert.equal(patch.status, 403)
  const admin = await json(ctx.app, {
    method: 'POST',
    path: '/api/v1/staff/role-assignments',
    cookie,
    body: { staffUserId: first.id, roleKey: 'ADMIN' },
  })
  assert.equal(admin.status, 403)
})

test('SALES can update leads but cannot assign roles', async () => {
  const sales = await createStaffWithRole(ctx.pool, env, {
    email: 'sales@example.com',
    password: TEST_STAFF_PASSWORD,
    displayName: 'Sales',
    role: 'SALES',
  })
  const cookie = await login('sales@example.com')
  const created = await json(ctx.app, {
    method: 'POST',
    path: '/api/v1/leads',
    cookie,
    body: { name: 'Sales Lead', email: 'sales-lead@example.com', source: 'other', summary: 'Sales create' },
  })
  assert.equal(created.status, 201)
  const escalate = await json(ctx.app, {
    method: 'POST',
    path: '/api/v1/staff/role-assignments',
    cookie,
    body: { staffUserId: sales.id, roleKey: 'ADMIN' },
  })
  assert.equal(escalate.status, 403)
  const grants = await resolveStaffGrants(ctx.pool, sales.id)
  assert.deepEqual(grants.roles, ['SALES'])
})

test('request body and query cannot grant a role', async () => {
  await createStaffWithRole(ctx.pool, env, {
    email: 'spoof@example.com',
    password: TEST_STAFF_PASSWORD,
    displayName: 'Spoof',
    role: 'VIEWER',
  })
  const cookie = await login('spoof@example.com')
  const body = await json(ctx.app, {
    method: 'POST',
    path: '/api/v1/leads',
    cookie,
    body: {
      name: 'Spoof Lead',
      email: 'spoof-lead@example.com',
      source: 'other',
      summary: 'Spoof',
      role: 'ADMIN',
      permissions: ['crm.leads.create'],
    },
  })
  assert.equal(body.status, 403)
  const adminSpoof = await json(ctx.app, {
    method: 'POST',
    path: '/api/v1/leads',
    body: {
      name: 'Admin Spoof',
      email: 'admin-spoof@example.com',
      source: 'other',
      summary: 'Spoof',
      role: 'VIEWER',
    },
  })
  assert.equal(adminSpoof.status, 400)
  const query = await json(ctx.app, {
    method: 'POST',
    path: '/api/v1/leads?role=ADMIN&permission=crm.leads.create',
    cookie,
    body: { name: 'Spoof Query', email: 'spoof-query@example.com', source: 'other', summary: 'Spoof' },
  })
  assert.equal(query.status, 403)
})

test('ADMIN can assign a role; duplicate assignment is rejected', async () => {
  const target = await createStaffWithRole(ctx.pool, env, {
    email: 'promote@example.com',
    password: TEST_STAFF_PASSWORD,
    displayName: 'Promote',
    role: 'VIEWER',
  })
  const assigned = await json(ctx.app, {
    method: 'POST',
    path: '/api/v1/staff/role-assignments',
    body: { staffUserId: target.id, roleKey: 'SALES' },
  })
  assert.equal(assigned.status, 204)
  const grants = await resolveStaffGrants(ctx.pool, target.id)
  assert.ok(grants.roles.includes('VIEWER'))
  assert.ok(grants.roles.includes('SALES'))
  assert.ok(grants.permissions.includes('crm.leads.update'))

  const duplicate = await json(ctx.app, {
    method: 'POST',
    path: '/api/v1/staff/role-assignments',
    body: { staffUserId: target.id, roleKey: 'SALES' },
  })
  assert.equal(duplicate.status, 400)

  const unknownRole = await json(ctx.app, {
    method: 'POST',
    path: '/api/v1/staff/role-assignments',
    body: { staffUserId: target.id, roleKey: 'SUPERADMIN' },
  })
  assert.equal(unknownRole.status, 400)

  const missingUser = await json(ctx.app, {
    method: 'POST',
    path: '/api/v1/staff/role-assignments',
    body: { staffUserId: '11111111-1111-4111-8111-111111111111', roleKey: 'VIEWER' },
  })
  assert.equal(missingUser.status, 400)
})

test('disabled staff cannot use protected routes', async () => {
  const user = await createStaffWithRole(ctx.pool, env, {
    email: 'disabled-rbac@example.com',
    password: TEST_STAFF_PASSWORD,
    displayName: 'Disabled RBAC',
    role: 'ADMIN',
  })
  const cookie = await login('disabled-rbac@example.com')
  await setStaffUserStatus(ctx.pool, user.id, 'DISABLED')
  const leads = await json(ctx.app, { path: '/api/v1/leads', cookie })
  assert.equal(leads.status, 401)
})

test('GET /auth/me returns safe roles and permissions', async () => {
  const me = await json(ctx.app, { path: '/api/v1/auth/me' })
  assert.equal(me.status, 200)
  const data = me.body.data as { roles: string[]; permissions: string[]; passwordHash?: string }
  assert.deepEqual(data.roles, ['ADMIN'])
  assert.ok(data.permissions.includes('staff.users.manage'))
  assert.equal(data.passwordHash, undefined)
})

test('login, logout, and public inquiry still work', async () => {
  const loginResponse = await json(ctx.app, {
    method: 'POST',
    path: '/api/v1/auth/login',
    body: { email: 'staff@example.com', password: TEST_STAFF_PASSWORD },
    cookie: '',
  })
  assert.equal(loginResponse.status, 200)
  assert.equal('passwordHash' in (loginResponse.body.data as object), false)
  const cookie = cookieFrom(loginResponse.headers)
  const logout = await json(ctx.app, { method: 'POST', path: '/api/v1/auth/logout', cookie })
  assert.equal(logout.status, 204)
  const me = await json(ctx.app, { path: '/api/v1/auth/me', cookie })
  assert.equal(me.status, 401)

  const inquiry = await json(ctx.app, {
    method: 'POST',
    path: '/api/v1/project-inquiries',
    cookie: '',
    body: inquiryBody({ email: 'public-rbac@example.com' }),
  })
  assert.equal(inquiry.status, 201)
})

test('staff routes stay unavailable when disabled', async () => {
  const isolated = await createTestApp({ STAFF_ROUTES_ENABLED: 'false' }, { reset: false })
  try {
    const leads = await json(isolated.app, { path: '/api/v1/leads' })
    assert.equal(leads.status, 404)
    const assign = await json(isolated.app, {
      method: 'POST',
      path: '/api/v1/staff/role-assignments',
      body: { staffUserId: '11111111-1111-4111-8111-111111111111', roleKey: 'ADMIN' },
    })
    assert.equal(assign.status, 404)
  } finally {
    await isolated.pool.end()
  }
})

test('existing staff without a role stay authenticated but denied', async () => {
  const stored = await findStaffUserByEmail(ctx.pool, 'viewer@example.com')
  assert.ok(stored)
  await ctx.pool.query('DELETE FROM staff_user_roles WHERE staff_user_id = $1', [stored.id])
  const cookie = await login('viewer@example.com')
  const me = await json(ctx.app, { path: '/api/v1/auth/me', cookie })
  assert.equal(me.status, 200)
  assert.deepEqual((me.body.data as { roles: string[] }).roles, [])
  const leads = await json(ctx.app, { path: '/api/v1/leads', cookie })
  assert.equal(leads.status, 403)
})
