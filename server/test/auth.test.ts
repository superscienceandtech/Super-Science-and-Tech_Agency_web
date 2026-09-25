import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { createStaffUser } from '../src/auth/authService.ts'
import { assignStaffRole } from '../src/auth/authorization.ts'
import { serializeSessionCookie } from '../src/auth/cookie.ts'
import { hashSessionToken } from '../src/auth/sessionToken.ts'
import { expireSession, findSessionByTokenHash } from '../src/auth/sessionRepository.ts'
import { findStaffUserByEmail, setStaffUserStatus } from '../src/auth/staffUserRepository.ts'
import { loadConfig } from '../src/config/env.ts'
import {
  TEST_SESSION_SECRET,
  TEST_STAFF_PASSWORD,
  cookieAttributes,
  cookieFrom,
  createTestApp,
  inquiryBody,
  json,
  testDatabaseUrl,
} from './helpers.ts'

const ctx = await createTestApp({}, { authenticate: false })
after(async () => {
  await ctx.pool.end()
})

const env = loadConfig({
  NODE_ENV: 'test',
  DATABASE_URL: testDatabaseUrl,
  CORS_ORIGIN: 'http://127.0.0.1:5173',
  AUTH_SESSION_SECRET: TEST_SESSION_SECRET,
})

test('staff user is created with a hashed password and unique email', async () => {
  const user = await createStaffUser(ctx.pool, env, {
    email: '  Ada.Staff@Example.com ',
    password: TEST_STAFF_PASSWORD,
    displayName: 'Ada Staff',
  })
  assert.equal(user.email, 'ada.staff@example.com')
  assert.notEqual(user.passwordHash, TEST_STAFF_PASSWORD)
  assert.match(user.passwordHash, /^\$argon2id\$/)
  assert.equal(user.status, 'ACTIVE')
  assert.equal(user.lastLoginAt, null)

  await assert.rejects(
    () =>
      createStaffUser(ctx.pool, env, {
        email: 'ada.staff@example.com',
        password: TEST_STAFF_PASSWORD,
        displayName: 'Duplicate',
      }),
    /already exists/,
  )
})

test('successful login sets an HttpOnly session cookie and returns a safe user', async () => {
  const response = await json(ctx.app, {
    method: 'POST',
    path: '/api/v1/auth/login',
    headers: { Origin: 'http://127.0.0.1:5173' },
    body: { email: 'ada.staff@example.com', password: TEST_STAFF_PASSWORD },
  })
  assert.equal(response.status, 200)
  const data = response.body.data as { id: string; email: string; displayName: string; status: string }
  assert.equal(data.email, 'ada.staff@example.com')
  assert.equal(data.displayName, 'Ada Staff')
  assert.equal(data.status, 'ACTIVE')
  assert.equal('passwordHash' in data, false)
  assert.equal(JSON.stringify(response.body).includes(TEST_STAFF_PASSWORD), false)
  assert.equal(JSON.stringify(response.body).includes('token'), false)

  const cookie = cookieAttributes(response.headers)
  assert.ok(cookie)
  assert.match(cookie, /HttpOnly/i)
  assert.match(cookie, /SameSite=Lax/i)
  assert.match(cookie, /Path=\//)
  assert.equal(/Secure/i.test(cookie), false)
  assert.equal(response.headers.get('access-control-allow-origin'), 'http://127.0.0.1:5173')
  assert.equal(response.headers.get('access-control-allow-credentials'), 'true')

  const stored = await findStaffUserByEmail(ctx.pool, 'ada.staff@example.com')
  assert.ok(stored?.lastLoginAt)
})

test('invalid email and invalid password use the same generic error', async () => {
  const missing = await json(ctx.app, {
    method: 'POST',
    path: '/api/v1/auth/login',
    body: { email: 'nobody@example.com', password: TEST_STAFF_PASSWORD },
  })
  const wrong = await json(ctx.app, {
    method: 'POST',
    path: '/api/v1/auth/login',
    body: { email: 'ada.staff@example.com', password: 'definitely-not-the-password' },
  })
  assert.equal(missing.status, 401)
  assert.equal(wrong.status, 401)
  assert.equal((missing.body.error as { message: string }).message, 'Invalid email or password.')
  assert.equal((wrong.body.error as { message: string }).message, 'Invalid email or password.')
  assert.equal(JSON.stringify(missing.body).includes('does not exist'), false)
  assert.equal(JSON.stringify(wrong.body).includes('Wrong password'), false)
})

test('disabled staff cannot log in', async () => {
  const user = await createStaffUser(ctx.pool, env, {
    email: 'disabled@example.com',
    password: TEST_STAFF_PASSWORD,
    displayName: 'Disabled Staff',
  })
  await setStaffUserStatus(ctx.pool, user.id, 'DISABLED')
  const response = await json(ctx.app, {
    method: 'POST',
    path: '/api/v1/auth/login',
    body: { email: 'disabled@example.com', password: TEST_STAFF_PASSWORD },
  })
  assert.equal(response.status, 401)
  assert.equal((response.body.error as { message: string }).message, 'Invalid email or password.')
})

test('GET /auth/me is 401 without a session and 200 with one', async () => {
  const anon = await json(ctx.app, { path: '/api/v1/auth/me' })
  assert.equal(anon.status, 401)

  const login = await json(ctx.app, {
    method: 'POST',
    path: '/api/v1/auth/login',
    body: { email: 'ada.staff@example.com', password: TEST_STAFF_PASSWORD },
  })
  const cookie = cookieFrom(login.headers)
  const me = await json(ctx.app, { path: '/api/v1/auth/me', cookie })
  assert.equal(me.status, 200)
  assert.equal((me.body.data as { email: string }).email, 'ada.staff@example.com')
  assert.equal('passwordHash' in (me.body.data as object), false)
})

test('staff routes require authentication', async () => {
  const unauth = await json(ctx.app, { path: '/api/v1/leads', cookie: '' })
  assert.equal(unauth.status, 401)
  assert.equal((unauth.body.error as { code: string }).code, 'UNAUTHENTICATED')

  const login = await json(ctx.app, {
    method: 'POST',
    path: '/api/v1/auth/login',
    body: { email: 'ada.staff@example.com', password: TEST_STAFF_PASSWORD },
  })
  const cookie = cookieFrom(login.headers)
  const unauthorized = await json(ctx.app, { path: '/api/v1/leads', cookie })
  assert.equal(unauthorized.status, 403)

  const ada = await findStaffUserByEmail(ctx.pool, 'ada.staff@example.com')
  assert.ok(ada)
  await assignStaffRole(ctx.pool, { staffUserId: ada.id, roleKey: 'ADMIN' })
  const leads = await json(ctx.app, { path: '/api/v1/leads', cookie })
  assert.equal(leads.status, 200)
  assert.ok(Array.isArray(leads.body.data))
})

test('logout revokes the session and clears the cookie', async () => {
  const login = await json(ctx.app, {
    method: 'POST',
    path: '/api/v1/auth/login',
    body: { email: 'ada.staff@example.com', password: TEST_STAFF_PASSWORD },
  })
  const cookie = cookieFrom(login.headers)
  assert.ok(cookie)
  const token = cookie.split('=')[1]
  const hash = hashSessionToken(token, TEST_SESSION_SECRET)

  const logout = await json(ctx.app, { method: 'POST', path: '/api/v1/auth/logout', cookie })
  assert.equal(logout.status, 204)
  const cleared = cookieAttributes(logout.headers)
  assert.ok(cleared)
  assert.match(cleared, /Max-Age=0/)

  const session = await findSessionByTokenHash(ctx.pool, hash)
  assert.ok(session?.revokedAt)

  const me = await json(ctx.app, { path: '/api/v1/auth/me', cookie })
  assert.equal(me.status, 401)
  const leads = await json(ctx.app, { path: '/api/v1/leads', cookie })
  assert.equal(leads.status, 401)

  const again = await json(ctx.app, { method: 'POST', path: '/api/v1/auth/logout', cookie: '' })
  assert.equal(again.status, 204)
})

test('expired sessions are rejected', async () => {
  const login = await json(ctx.app, {
    method: 'POST',
    path: '/api/v1/auth/login',
    body: { email: 'ada.staff@example.com', password: TEST_STAFF_PASSWORD },
  })
  const cookie = cookieFrom(login.headers)
  assert.ok(cookie)
  const token = cookie.split('=')[1]
  const session = await findSessionByTokenHash(ctx.pool, hashSessionToken(token, TEST_SESSION_SECRET))
  assert.ok(session)
  await expireSession(ctx.pool, session.id, new Date(Date.now() - 1000))

  const me = await json(ctx.app, { path: '/api/v1/auth/me', cookie })
  assert.equal(me.status, 401)
})

test('failed login does not set lastLoginAt', async () => {
  const before = await findStaffUserByEmail(ctx.pool, 'ada.staff@example.com')
  await json(ctx.app, {
    method: 'POST',
    path: '/api/v1/auth/login',
    body: { email: 'ada.staff@example.com', password: 'wrong-password-12' },
  })
  const after = await findStaffUserByEmail(ctx.pool, 'ada.staff@example.com')
  assert.equal(after?.lastLoginAt, before?.lastLoginAt)
})

test('login rate limiting returns 429', async () => {
  const isolated = await createTestApp({}, { loginRateMax: 2, reset: false, authenticate: false })
  try {
    const first = await json(isolated.app, {
      method: 'POST',
      path: '/api/v1/auth/login',
      body: { email: 'rate@example.com', password: 'wrong-password-12' },
    })
    const second = await json(isolated.app, {
      method: 'POST',
      path: '/api/v1/auth/login',
      body: { email: 'rate@example.com', password: 'wrong-password-12' },
    })
    const third = await json(isolated.app, {
      method: 'POST',
      path: '/api/v1/auth/login',
      body: { email: 'rate@example.com', password: 'wrong-password-12' },
    })
    assert.equal(first.status, 401)
    assert.equal(second.status, 401)
    assert.equal(third.status, 429)
  } finally {
    await isolated.pool.end()
  }
})

test('public project inquiry remains usable without authentication', async () => {
  const response = await json(ctx.app, {
    method: 'POST',
    path: '/api/v1/project-inquiries',
    cookie: '',
    body: inquiryBody({ email: 'public-auth@example.com' }),
  })
  assert.equal(response.status, 201)
})

test('production cookie options are Secure and HttpOnly', () => {
  const production = loadConfig({
    NODE_ENV: 'production',
    DATABASE_URL: testDatabaseUrl,
    CORS_ORIGIN: 'https://superscience.tech',
    API_HOST: '127.0.0.1',
    AUTH_SESSION_SECRET: TEST_SESSION_SECRET,
    STAFF_ROUTES_ENABLED: 'false',
  })
  const cookie = serializeSessionCookie(production, 'opaque-test-token')
  assert.match(cookie, /HttpOnly/)
  assert.match(cookie, /Secure/)
  assert.match(cookie, /SameSite=Lax/)
  assert.match(cookie, /Path=\//)
})

test('invalid session cookies are rejected', async () => {
  const malformed = await json(ctx.app, {
    path: '/api/v1/auth/me',
    cookie: 'sst_staff_session=not-a-valid-session-token',
  })
  const unknown = await json(ctx.app, {
    path: '/api/v1/auth/me',
    cookie: 'sst_staff_session=AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
  })
  assert.equal(malformed.status, 401)
  assert.equal(unknown.status, 401)
})

test('login rejects a disallowed Origin', async () => {
  const response = await json(ctx.app, {
    method: 'POST',
    path: '/api/v1/auth/login',
    headers: { Origin: 'https://evil.example' },
    body: { email: 'ada.staff@example.com', password: TEST_STAFF_PASSWORD },
  })
  assert.equal(response.status, 403)
})

test('production rejects insecure cookie configuration and short secrets', () => {
  assert.throws(
    () =>
      loadConfig({
        NODE_ENV: 'production',
        DATABASE_URL: testDatabaseUrl,
        CORS_ORIGIN: 'https://superscience.tech',
        API_HOST: '127.0.0.1',
        AUTH_SESSION_SECRET: TEST_SESSION_SECRET,
        AUTH_COOKIE_SECURE: 'false',
        STAFF_ROUTES_ENABLED: 'false',
      }),
    /AUTH_COOKIE_SECURE must be true/,
  )
  assert.throws(
    () =>
      loadConfig({
        NODE_ENV: 'test',
        DATABASE_URL: testDatabaseUrl,
        CORS_ORIGIN: 'http://127.0.0.1:5173',
        AUTH_SESSION_SECRET: 'too-short',
      }),
    /AUTH_SESSION_SECRET must be at least 32/,
  )
})

test('session foreign key rejects a missing staff user', async () => {
  await assert.rejects(
    () =>
      ctx.pool.query(
        `INSERT INTO staff_sessions (staff_user_id, token_hash, expires_at)
         VALUES ($1, $2, now() + interval '1 hour')`,
        ['11111111-1111-4111-8111-111111111111', 'orphan-hash'],
      ),
    /foreign key|staff_sessions_staff_user_id_fkey/i,
  )
})
