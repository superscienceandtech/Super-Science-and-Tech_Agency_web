import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { findSessionByTokenHash } from '../src/auth/sessionRepository.ts'
import { hashSessionToken } from '../src/auth/sessionToken.ts'
import { findStaffUserByEmail } from '../src/auth/staffUserRepository.ts'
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

function assertNoSecrets(body: Record<string, unknown>) {
  const serialized = JSON.stringify(body)
  assert.equal(serialized.includes('passwordHash'), false)
  assert.equal(serialized.includes('password_hash'), false)
  assert.equal(serialized.includes('tokenHash'), false)
  assert.equal(serialized.includes('token_hash'), false)
  assert.equal(serialized.includes(TEST_STAFF_PASSWORD), false)
  assert.equal(serialized.includes(TEST_SESSION_SECRET), false)
}

test('unauthenticated staff directory is 401', async () => {
  const list = await json(ctx.app, { path: '/api/v1/staff/users', cookie: '' })
  assert.equal(list.status, 401)
})

test('VIEWER, STAFF, and SALES cannot read the staff directory', async () => {
  await createStaffWithRole(ctx.pool, env, {
    email: 'dir-viewer@example.com',
    password: TEST_STAFF_PASSWORD,
    displayName: 'Dir Viewer',
    role: 'VIEWER',
  })
  await createStaffWithRole(ctx.pool, env, {
    email: 'dir-staff@example.com',
    password: TEST_STAFF_PASSWORD,
    displayName: 'Dir Staff',
    role: 'STAFF',
  })
  await createStaffWithRole(ctx.pool, env, {
    email: 'dir-sales@example.com',
    password: TEST_STAFF_PASSWORD,
    displayName: 'Dir Sales',
    role: 'SALES',
  })
  for (const email of ['dir-viewer@example.com', 'dir-staff@example.com', 'dir-sales@example.com']) {
    const cookie = await login(email)
    const list = await json(ctx.app, { path: '/api/v1/staff/users', cookie })
    assert.equal(list.status, 403)
    const admin = await findStaffUserByEmail(ctx.pool, 'staff@example.com')
    assert.ok(admin)
    const detail = await json(ctx.app, { path: `/api/v1/staff/users/${admin.id}`, cookie })
    assert.equal(detail.status, 403)
  }
})

test('MANAGER can read staff directory and ADMIN can too', async () => {
  const manager = await createStaffWithRole(ctx.pool, env, {
    email: 'dir-manager@example.com',
    password: TEST_STAFF_PASSWORD,
    displayName: 'Dir Manager',
    role: 'MANAGER',
  })
  const cookie = await login('dir-manager@example.com')
  const list = await json(ctx.app, { path: '/api/v1/staff/users', cookie })
  assert.equal(list.status, 200)
  const payload = list.body as { data: { id: string; roles: string[] }[]; meta: { page: number; limit: number; total: number } }
  assert.ok(Array.isArray(payload.data))
  assert.equal(payload.meta.page, 1)
  assert.ok(payload.meta.total >= 1)
  assert.ok(payload.meta.limit <= 100)
  assertNoSecrets(list.body)

  const detail = await json(ctx.app, { path: `/api/v1/staff/users/${manager.id}`, cookie })
  assert.equal(detail.status, 200)
  const data = detail.body.data as { email: string; roles: string[]; permissions: string[] }
  assert.equal(data.email, 'dir-manager@example.com')
  assert.ok(data.roles.includes('MANAGER'))
  assert.ok(data.permissions.includes('staff.users.read'))
  assertNoSecrets(detail.body)

  const adminList = await json(ctx.app, { path: '/api/v1/staff/users' })
  assert.equal(adminList.status, 200)
})

test('ADMIN can assign and remove roles; others cannot', async () => {
  const target = await createStaffWithRole(ctx.pool, env, {
    email: 'role-target@example.com',
    password: TEST_STAFF_PASSWORD,
    displayName: 'Role Target',
    role: 'VIEWER',
  })
  const salesCookie = await login('dir-sales@example.com')
  const denied = await json(ctx.app, {
    method: 'POST',
    path: '/api/v1/staff/role-assignments',
    cookie: salesCookie,
    body: { staffUserId: target.id, roleKey: 'SALES' },
  })
  assert.equal(denied.status, 403)

  const assigned = await json(ctx.app, {
    method: 'POST',
    path: '/api/v1/staff/role-assignments',
    body: { staffUserId: target.id, roleKey: 'SALES' },
  })
  assert.equal(assigned.status, 204)

  const extra = await json(ctx.app, {
    method: 'POST',
    path: '/api/v1/staff/role-assignments',
    body: { staffUserId: target.id, roleKey: 'SALES', permissions: ['staff.users.manage'], isAdmin: true },
  })
  assert.equal(extra.status, 400)

  const unknown = await json(ctx.app, {
    method: 'POST',
    path: '/api/v1/staff/role-assignments',
    body: { staffUserId: target.id, roleKey: 'SUPERADMIN' },
  })
  assert.equal(unknown.status, 400)

  const removed = await json(ctx.app, {
    method: 'DELETE',
    path: `/api/v1/staff/users/${target.id}/roles/SALES`,
  })
  assert.equal(removed.status, 204)
  const after = await json(ctx.app, { path: `/api/v1/staff/users/${target.id}` })
  assert.deepEqual((after.body.data as { roles: string[] }).roles, ['VIEWER'])

  const invalidRemove = await json(ctx.app, {
    method: 'DELETE',
    path: `/api/v1/staff/users/${target.id}/roles/SUPERADMIN`,
  })
  assert.equal(invalidRemove.status, 400)

  const salesRemove = await json(ctx.app, {
    method: 'DELETE',
    path: `/api/v1/staff/users/${target.id}/roles/VIEWER`,
    cookie: salesCookie,
  })
  assert.equal(salesRemove.status, 403)
})

test('ADMIN can disable and re-enable a user; unauthorized cannot', async () => {
  const target = await createStaffWithRole(ctx.pool, env, {
    email: 'status-target@example.com',
    password: TEST_STAFF_PASSWORD,
    displayName: 'Status Target',
    role: 'SALES',
  })
  const cookie = await login('status-target@example.com')
  const token = cookie.split('=')[1]
  const before = await findSessionByTokenHash(ctx.pool, hashSessionToken(token, TEST_SESSION_SECRET))
  assert.ok(before)
  assert.equal(before.revokedAt, null)

  const managerCookie = await login('dir-manager@example.com')
  const denied = await json(ctx.app, {
    method: 'PATCH',
    path: `/api/v1/staff/users/${target.id}/status`,
    cookie: managerCookie,
    body: { status: 'DISABLED' },
  })
  assert.equal(denied.status, 403)

  const disabled = await json(ctx.app, {
    method: 'PATCH',
    path: `/api/v1/staff/users/${target.id}/status`,
    body: { status: 'DISABLED' },
  })
  assert.equal(disabled.status, 200)
  assert.equal((disabled.body.data as { status: string }).status, 'DISABLED')
  assertNoSecrets(disabled.body)

  const after = await findSessionByTokenHash(ctx.pool, hashSessionToken(token, TEST_SESSION_SECRET))
  assert.ok(after?.revokedAt)
  const stale = await json(ctx.app, { path: '/api/v1/leads', cookie })
  assert.equal(stale.status, 401)
  const loginDenied = await json(ctx.app, {
    method: 'POST',
    path: '/api/v1/auth/login',
    body: { email: 'status-target@example.com', password: TEST_STAFF_PASSWORD },
    cookie: '',
  })
  assert.equal(loginDenied.status, 401)

  const enabled = await json(ctx.app, {
    method: 'PATCH',
    path: `/api/v1/staff/users/${target.id}/status`,
    body: { status: 'ACTIVE' },
  })
  assert.equal(enabled.status, 200)
  const staleAfterEnable = await json(ctx.app, { path: '/api/v1/leads', cookie })
  assert.equal(staleAfterEnable.status, 401)
  const fresh = await login('status-target@example.com')
  const leads = await json(ctx.app, { path: '/api/v1/leads', cookie: fresh })
  assert.equal(leads.status, 200)
})

test('last-admin and self-disable protections', async () => {
  const admin = await findStaffUserByEmail(ctx.pool, 'staff@example.com')
  assert.ok(admin)

  const selfDisable = await json(ctx.app, {
    method: 'PATCH',
    path: `/api/v1/staff/users/${admin.id}/status`,
    body: { status: 'DISABLED' },
  })
  assert.equal(selfDisable.status, 409)

  const selfDemote = await json(ctx.app, {
    method: 'DELETE',
    path: `/api/v1/staff/users/${admin.id}/roles/ADMIN`,
  })
  assert.equal(selfDemote.status, 409)

  const extra = await createStaffWithRole(ctx.pool, env, {
    email: 'extra-admin@example.com',
    password: TEST_STAFF_PASSWORD,
    displayName: 'Extra Admin',
    role: 'ADMIN',
  })
  const selfDemoteWhenNotLast = await json(ctx.app, {
    method: 'DELETE',
    path: `/api/v1/staff/users/${extra.id}/roles/ADMIN`,
  })
  assert.equal(selfDemoteWhenNotLast.status, 204)

  const restoreExtra = await json(ctx.app, {
    method: 'POST',
    path: '/api/v1/staff/role-assignments',
    body: { staffUserId: extra.id, roleKey: 'ADMIN' },
  })
  assert.equal(restoreExtra.status, 204)

  const disableExtra = await json(ctx.app, {
    method: 'PATCH',
    path: `/api/v1/staff/users/${extra.id}/status`,
    body: { status: 'DISABLED' },
  })
  assert.equal(disableExtra.status, 200)

  const stillProtected = await json(ctx.app, {
    method: 'DELETE',
    path: `/api/v1/staff/users/${admin.id}/roles/ADMIN`,
  })
  assert.equal(stillProtected.status, 409)
})

test('status schema rejects unknown fields', async () => {
  const target = await findStaffUserByEmail(ctx.pool, 'role-target@example.com')
  assert.ok(target)
  const response = await json(ctx.app, {
    method: 'PATCH',
    path: `/api/v1/staff/users/${target.id}/status`,
    body: { status: 'DISABLED', role: 'ADMIN', passwordHash: 'nope' },
  })
  assert.equal(response.status, 400)
})

test('P5B/P5C regression and public inquiry remain intact', async () => {
  const loginResponse = await json(ctx.app, {
    method: 'POST',
    path: '/api/v1/auth/login',
    body: { email: 'staff@example.com', password: TEST_STAFF_PASSWORD },
    cookie: '',
  })
  assert.equal(loginResponse.status, 200)
  const cookie = cookieFrom(loginResponse.headers)
  const me = await json(ctx.app, { path: '/api/v1/auth/me', cookie })
  assert.equal(me.status, 200)
  assert.ok(((me.body.data as { roles: string[] }).roles).includes('ADMIN'))
  const leads = await json(ctx.app, { path: '/api/v1/leads', cookie })
  assert.equal(leads.status, 200)
  const logout = await json(ctx.app, { method: 'POST', path: '/api/v1/auth/logout', cookie })
  assert.equal(logout.status, 204)
  const inquiry = await json(ctx.app, {
    method: 'POST',
    path: '/api/v1/project-inquiries',
    cookie: '',
    body: inquiryBody({ email: 'public-p5d@example.com' }),
  })
  assert.equal(inquiry.status, 201)
})

test('staff management stays unavailable when staff routes are disabled', async () => {
  const isolated = await createTestApp({ STAFF_ROUTES_ENABLED: 'false' }, { reset: false })
  try {
    const list = await json(isolated.app, { path: '/api/v1/staff/users' })
    assert.equal(list.status, 404)
  } finally {
    await isolated.pool.end()
  }
})
