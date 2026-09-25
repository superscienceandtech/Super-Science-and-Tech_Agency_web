import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { serializeClientSessionCookie } from '../src/auth/cookie.ts'
import { findSessionByTokenHash } from '../src/auth/sessionRepository.ts'
import { hashSessionToken } from '../src/auth/sessionToken.ts'
import { assignClientOrganization, expireClientSession } from '../src/client/clientAuthService.ts'
import { findClientSessionByTokenHash } from '../src/client/clientSessionRepository.ts'
import { findClientUserByEmail, setClientUserStatus } from '../src/client/clientUserRepository.ts'
import { hashClientSessionToken } from '../src/client/sessionToken.ts'
import { loadConfig } from '../src/config/env.ts'
import {
  TEST_CLIENT_COOKIE_NAME,
  TEST_CLIENT_PASSWORD,
  TEST_SESSION_SECRET,
  cookieAttributes,
  cookieFrom,
  createClientWithMembership,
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

async function createOrg(name: string, slug: string) {
  const response = await json(ctx.app, {
    method: 'POST',
    path: '/api/v1/organizations',
    body: { name, slug },
  })
  assert.equal(response.status, 201)
  return response.body.data as { id: string; name: string; slug: string }
}

const orgA = await createOrg('Client Org A', 'client-org-a')
const orgB = await createOrg('Client Org B', 'client-org-b')

await createClientWithMembership(ctx.pool, env, {
  email: 'client-viewer@example.com',
  password: TEST_CLIENT_PASSWORD,
  name: 'Client Viewer',
  organizationId: orgA.id,
  role: 'CLIENT_VIEWER',
})
await createClientWithMembership(ctx.pool, env, {
  email: 'client-member@example.com',
  password: TEST_CLIENT_PASSWORD,
  name: 'Client Member',
  organizationId: orgA.id,
  role: 'CLIENT_MEMBER',
})
await createClientWithMembership(ctx.pool, env, {
  email: 'client-admin@example.com',
  password: TEST_CLIENT_PASSWORD,
  name: 'Client Admin',
  organizationId: orgA.id,
  role: 'CLIENT_ADMIN',
})
const multi = await createClientWithMembership(ctx.pool, env, {
  email: 'client-multi@example.com',
  password: TEST_CLIENT_PASSWORD,
  name: 'Client Multi',
  organizationId: orgA.id,
  role: 'CLIENT_MEMBER',
})
await assignClientOrganization(ctx.pool, {
  clientUserId: multi.id,
  organizationId: orgB.id,
  roleKey: 'CLIENT_ADMIN',
})

async function loginClient(email: string, password = TEST_CLIENT_PASSWORD) {
  const response = await json(ctx.app, {
    method: 'POST',
    path: '/api/v1/client/auth/login',
    body: { email, password },
    cookie: '',
    headers: { Origin: 'http://127.0.0.1:5173' },
  })
  return response
}

function clientCookie(response: { headers: Headers }) {
  const cookie = cookieFrom(response.headers, TEST_CLIENT_COOKIE_NAME)
  assert.ok(cookie)
  return cookie
}

function assertNoSecrets(body: Record<string, unknown>, token?: string) {
  const serialized = JSON.stringify(body)
  assert.equal(serialized.includes('passwordHash'), false)
  assert.equal(serialized.includes('password_hash'), false)
  assert.equal(serialized.includes('tokenHash'), false)
  assert.equal(serialized.includes('token_hash'), false)
  assert.equal(serialized.includes(TEST_CLIENT_PASSWORD), false)
  assert.equal(serialized.includes(TEST_SESSION_SECRET), false)
  if (token) assert.equal(serialized.includes(token), false)
}

test('valid client login succeeds and stores a hashed session', async () => {
  const response = await loginClient('client-viewer@example.com')
  assert.equal(response.status, 200)
  const data = response.body.data as { email: string; name: string; passwordHash?: string }
  assert.equal(data.email, 'client-viewer@example.com')
  assert.equal(data.name, 'Client Viewer')
  assert.equal(data.passwordHash, undefined)
  const cookie = cookieAttributes(response.headers, TEST_CLIENT_COOKIE_NAME)
  assert.ok(cookie)
  assert.match(cookie, /HttpOnly/i)
  assert.match(cookie, /SameSite=Lax/i)
  assert.equal(/sst_staff_session=/.test(cookie), false)
  const token = cookieFrom(response.headers, TEST_CLIENT_COOKIE_NAME)?.slice(`${TEST_CLIENT_COOKIE_NAME}=`.length)
  assert.ok(token)
  const stored = await findClientSessionByTokenHash(ctx.pool, hashClientSessionToken(token, TEST_SESSION_SECRET))
  assert.ok(stored)
  assert.notEqual(stored.tokenHash, token)
  assert.equal(stored.revokedAt, null)
  const staffHit = await findSessionByTokenHash(ctx.pool, hashSessionToken(token, TEST_SESSION_SECRET))
  assert.equal(staffHit, undefined)
  const user = await findClientUserByEmail(ctx.pool, 'client-viewer@example.com')
  assert.ok(user?.lastLoginAt)
  assertNoSecrets(response.body, token)
})

test('invalid password and unknown email fail generically', async () => {
  const wrong = await loginClient('client-viewer@example.com', 'definitely-not-the-password')
  const unknown = await loginClient('missing-client@example.com')
  assert.equal(wrong.status, 401)
  assert.equal(unknown.status, 401)
  assert.equal((wrong.body.error as { message: string }).message, (unknown.body.error as { message: string }).message)
  const user = await findClientUserByEmail(ctx.pool, 'client-viewer@example.com')
  const failed = await json(ctx.app, {
    method: 'POST',
    path: '/api/v1/client/auth/login',
    body: { email: 'client-late@example.com', password: TEST_CLIENT_PASSWORD },
    cookie: '',
  })
  assert.equal(failed.status, 401)
  assert.ok(user?.lastLoginAt)
})

test('disabled client cannot login or use an existing session', async () => {
  const created = await createClientWithMembership(ctx.pool, env, {
    email: 'client-disabled@example.com',
    password: TEST_CLIENT_PASSWORD,
    name: 'Disabled Client',
    organizationId: orgA.id,
    role: 'CLIENT_MEMBER',
  })
  const before = await loginClient('client-disabled@example.com')
  assert.equal(before.status, 200)
  const cookie = clientCookie(before)
  await setClientUserStatus(ctx.pool, created.id, 'DISABLED')
  const after = await loginClient('client-disabled@example.com')
  assert.equal(after.status, 401)
  const me = await json(ctx.app, { path: '/api/v1/client/auth/me', cookie })
  assert.equal(me.status, 401)
})

test('client login is rate limited', async () => {
  const isolated = await createTestApp({}, { loginRateMax: 2, reset: false, authenticate: false })
  try {
    for (let index = 0; index < 2; index += 1) {
      const response = await json(isolated.app, {
        method: 'POST',
        path: '/api/v1/client/auth/login',
        body: { email: 'rate-client@example.com', password: TEST_CLIENT_PASSWORD },
        cookie: '',
      })
      assert.equal(response.status, 401)
    }
    const limited = await json(isolated.app, {
      method: 'POST',
      path: '/api/v1/client/auth/login',
      body: { email: 'rate-client@example.com', password: TEST_CLIENT_PASSWORD },
      cookie: '',
    })
    assert.equal(limited.status, 429)
  } finally {
    await isolated.pool.end()
  }
})

test('logout revokes the client session and does not affect staff', async () => {
  const response = await loginClient('client-member@example.com')
  const cookie = clientCookie(response)
  const token = cookie.slice(`${TEST_CLIENT_COOKIE_NAME}=`.length)
  const logout = await json(ctx.app, { method: 'POST', path: '/api/v1/client/auth/logout', cookie })
  assert.equal(logout.status, 204)
  const me = await json(ctx.app, { path: '/api/v1/client/auth/me', cookie })
  assert.equal(me.status, 401)
  const stored = await findClientSessionByTokenHash(ctx.pool, hashClientSessionToken(token, TEST_SESSION_SECRET))
  assert.ok(stored?.revokedAt)
  const staffMe = await json(ctx.app, { path: '/api/v1/auth/me' })
  assert.equal(staffMe.status, 200)
})

test('expired client session is rejected', async () => {
  const response = await loginClient('client-admin@example.com')
  const cookie = clientCookie(response)
  const token = cookie.slice(`${TEST_CLIENT_COOKIE_NAME}=`.length)
  const session = await findClientSessionByTokenHash(ctx.pool, hashClientSessionToken(token, TEST_SESSION_SECRET))
  assert.ok(session)
  await expireClientSession(ctx.pool, session.id, new Date(Date.now() - 1000))
  const me = await json(ctx.app, { path: '/api/v1/client/auth/me', cookie })
  assert.equal(me.status, 401)
})

test('GET /client/auth/me returns safe identity and organization metadata', async () => {
  const cookie = clientCookie(await loginClient('client-member@example.com'))
  const me = await json(ctx.app, { path: '/api/v1/client/auth/me', cookie })
  assert.equal(me.status, 200)
  const data = me.body.data as {
    email: string
    roles: string[]
    permissions: string[]
    organizations: Array<{ id: string; status: string }>
    activeOrganization: { id: string; slug: string }
    passwordHash?: string
  }
  assert.equal(data.email, 'client-member@example.com')
  assert.deepEqual(data.roles, ['CLIENT_MEMBER'])
  assert.ok(data.permissions.includes('portal.profile.read'))
  assert.ok(data.permissions.includes('portal.organizations.read'))
  assert.equal(data.permissions.includes('crm.leads.read'), false)
  assert.equal(data.permissions.includes('staff.users.manage'), false)
  assert.equal(data.activeOrganization.id, orgA.id)
  assert.equal(data.organizations[0]?.id, orgA.id)
  assert.equal(data.passwordHash, undefined)
  assertNoSecrets(me.body)
  const anon = await json(ctx.app, { path: '/api/v1/client/auth/me', cookie: '' })
  assert.equal(anon.status, 401)
})

test('client organization scope is membership-based and cannot be spoofed', async () => {
  const cookie = clientCookie(await loginClient('client-member@example.com'))
  const spoof = await json(ctx.app, {
    method: 'POST',
    path: '/api/v1/client/auth/organization',
    body: { organizationId: orgB.id },
    cookie,
  })
  assert.equal(spoof.status, 400)
  const query = await json(ctx.app, {
    path: `/api/v1/client/profile?organizationId=${orgB.id}`,
    cookie,
  })
  assert.equal(query.status, 200)
  assert.equal((query.body.data as { email: string }).email, 'client-member@example.com')
})

test('multi-organization clients must select an active organization', async () => {
  const cookie = clientCookie(await loginClient('client-multi@example.com'))
  const me = await json(ctx.app, { path: '/api/v1/client/auth/me', cookie })
  const data = me.body.data as { activeOrganization: null; roles: string[] }
  assert.equal(data.activeOrganization, null)
  assert.deepEqual(data.roles, [])
  const profile = await json(ctx.app, { path: '/api/v1/client/profile', cookie })
  assert.equal(profile.status, 403)
  const selected = await json(ctx.app, {
    method: 'POST',
    path: '/api/v1/client/auth/organization',
    body: { organizationId: orgB.id },
    cookie,
  })
  assert.equal(selected.status, 204)
  const after = await json(ctx.app, { path: '/api/v1/client/auth/me', cookie })
  assert.equal((after.body.data as { activeOrganization: { id: string }; roles: string[] }).activeOrganization.id, orgB.id)
  assert.deepEqual((after.body.data as { roles: string[] }).roles, ['CLIENT_ADMIN'])
})

test('disabled organizations do not grant client access', async () => {
  const isolated = await createClientWithMembership(ctx.pool, env, {
    email: 'client-disabled-org@example.com',
    password: TEST_CLIENT_PASSWORD,
    name: 'Disabled Org Client',
    organizationId: orgB.id,
    role: 'CLIENT_MEMBER',
  })
  await ctx.pool.query(`UPDATE organizations SET status = 'DISABLED' WHERE id = $1`, [orgB.id])
  const cookie = clientCookie(await loginClient(isolated.email))
  const me = await json(ctx.app, { path: '/api/v1/client/auth/me', cookie })
  assert.equal((me.body.data as { activeOrganization: null }).activeOrganization, null)
  const select = await json(ctx.app, {
    method: 'POST',
    path: '/api/v1/client/auth/organization',
    body: { organizationId: orgB.id },
    cookie,
  })
  assert.equal(select.status, 400)
  const profile = await json(ctx.app, { path: '/api/v1/client/profile', cookie })
  assert.equal(profile.status, 403)
  await ctx.pool.query(`UPDATE organizations SET status = 'ACTIVE' WHERE id = $1`, [orgB.id])
})

test('client roles grant only client permissions', async () => {
  const viewerCookie = clientCookie(await loginClient('client-viewer@example.com'))
  const memberCookie = clientCookie(await loginClient('client-member@example.com'))
  const viewerProfile = await json(ctx.app, { path: '/api/v1/client/profile', cookie: viewerCookie })
  const viewerOrgs = await json(ctx.app, { path: '/api/v1/client/organizations', cookie: viewerCookie })
  const memberOrgs = await json(ctx.app, { path: '/api/v1/client/organizations', cookie: memberCookie })
  assert.equal(viewerProfile.status, 200)
  assert.equal(viewerOrgs.status, 403)
  assert.equal(memberOrgs.status, 200)
  assert.equal(((memberOrgs.body.data as { id: string }[]) ?? []).some((row) => row.id === orgA.id), true)
  const injected = await json(ctx.app, {
    method: 'POST',
    path: '/api/v1/client/auth/login',
    body: { email: 'client-viewer@example.com', password: TEST_CLIENT_PASSWORD, roleKey: 'ADMIN', permissions: ['crm.leads.read'] },
    cookie: '',
  })
  assert.equal(injected.status, 400)
  const selfAssign = await json(ctx.app, {
    method: 'POST',
    path: '/api/v1/client/role-assignments',
    body: { roleKey: 'CLIENT_ADMIN' },
    cookie: viewerCookie,
  })
  assert.equal(selfAssign.status, 404)
})

test('staff and client sessions cannot authenticate as each other', async () => {
  const client = await loginClient('client-member@example.com')
  const clientCookieValue = clientCookie(client)
  const staffOnClient = await json(ctx.app, { path: '/api/v1/client/auth/me' })
  assert.equal(staffOnClient.status, 401)
  const clientOnStaff = await json(ctx.app, { path: '/api/v1/auth/me', cookie: clientCookieValue })
  assert.equal(clientOnStaff.status, 401)
  const clientOnCrm = await json(ctx.app, { path: '/api/v1/leads', cookie: clientCookieValue })
  assert.equal(clientOnCrm.status, 401)
  const staffMe = await json(ctx.app, { path: '/api/v1/auth/me', cookie: clientCookieValue })
  assert.equal((staffMe.body.data as { roles?: string[] } | undefined)?.roles, undefined)
})

test('client login rejects a disallowed origin and keeps CORS explicit', async () => {
  const blocked = await json(ctx.app, {
    method: 'POST',
    path: '/api/v1/client/auth/login',
    headers: { Origin: 'https://evil.example' },
    body: { email: 'client-member@example.com', password: TEST_CLIENT_PASSWORD },
    cookie: '',
  })
  assert.equal(blocked.status, 403)
  const allowed = await loginClient('client-member@example.com')
  assert.equal(allowed.status, 200)
  assert.equal(allowed.headers.get('access-control-allow-origin'), 'http://127.0.0.1:5173')
  assert.equal(allowed.headers.get('access-control-allow-credentials'), 'true')
})

test('client cookies are Secure in production and never carry staff names', () => {
  const production = loadConfig({
    NODE_ENV: 'production',
    DATABASE_URL: testDatabaseUrl,
    CORS_ORIGIN: 'https://superscience.tech',
    API_HOST: '127.0.0.1',
    AUTH_SESSION_SECRET: TEST_SESSION_SECRET,
    STAFF_ROUTES_ENABLED: 'false',
  })
  const cookie = serializeClientSessionCookie(production, 'opaque-test-token')
  assert.match(cookie, /sst_client_session=/)
  assert.match(cookie, /HttpOnly/)
  assert.match(cookie, /Secure/)
  assert.equal(/sst_staff_session=/.test(cookie), false)
  assert.notEqual(production.AUTH_CLIENT_COOKIE_NAME, production.AUTH_COOKIE_NAME)
})

test('client auth remains available when staff routes are disabled', async () => {
  const isolated = await createTestApp({ STAFF_ROUTES_ENABLED: 'false' }, { reset: false, authenticate: false })
  try {
    const response = await json(isolated.app, {
      method: 'POST',
      path: '/api/v1/client/auth/login',
      body: { email: 'client-member@example.com', password: TEST_CLIENT_PASSWORD },
      cookie: '',
    })
    assert.equal(response.status, 200)
    const cookie = cookieFrom(response.headers, TEST_CLIENT_COOKIE_NAME)
    assert.ok(cookie)
    const me = await json(isolated.app, { path: '/api/v1/client/auth/me', cookie })
    assert.equal(me.status, 200)
    const leads = await json(isolated.app, { path: '/api/v1/leads', cookie })
    assert.equal(leads.status, 404)
  } finally {
    await isolated.pool.end()
  }
})

test('public intake and staff CRM remain intact', async () => {
  const inquiry = await json(ctx.app, {
    method: 'POST',
    path: '/api/v1/project-inquiries',
    cookie: '',
    body: inquiryBody({ email: 'p6-intake@example.com' }),
  })
  assert.equal(inquiry.status, 201)
  const leads = await json(ctx.app, { path: '/api/v1/leads' })
  assert.equal(leads.status, 200)
  const staffMe = await json(ctx.app, { path: '/api/v1/auth/me' })
  assert.equal(staffMe.status, 200)
  assert.deepEqual((staffMe.body.data as { roles: string[] }).roles, ['ADMIN'])
})
