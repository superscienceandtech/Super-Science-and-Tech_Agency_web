import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { errorHandler } from '../src/middleware/errorHandler.ts'
import { loadConfig } from '../src/config/env.ts'
import { createTestApp, inquiryBody, json, raw, TEST_SESSION_SECRET, testDatabaseUrl } from './helpers.ts'

const ctx = await createTestApp()
after(async () => {
  await ctx.pool.end()
})

const allowedOrigin = 'http://127.0.0.1:5173'

test('GET /health includes API security headers', async () => {
  const response = await json(ctx.app, { path: '/health' })
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff')
  assert.equal(response.headers.get('referrer-policy'), 'no-referrer')
  assert.equal(response.headers.get('x-frame-options'), 'DENY')
  assert.match(response.headers.get('content-security-policy') ?? '', /frame-ancestors 'none'/)
  assert.equal(response.headers.get('cache-control'), 'no-store')
  assert.equal(response.headers.get('x-powered-by'), null)
  assert.equal(response.headers.get('strict-transport-security'), null)
})

test('CORS allows a configured origin', async () => {
  const response = await json(ctx.app, {
    method: 'POST',
    path: '/api/v1/project-inquiries',
    headers: { Origin: allowedOrigin },
    body: inquiryBody({ email: 'cors-allow@example.com' }),
  })
  assert.equal(response.status, 201)
  assert.equal(response.headers.get('access-control-allow-origin'), allowedOrigin)
})

test('CORS rejects a disallowed origin before persistence', async () => {
  const response = await json(ctx.app, {
    method: 'POST',
    path: '/api/v1/project-inquiries',
    headers: { Origin: 'https://evil.example' },
    body: inquiryBody({ email: 'cors-deny@example.com' }),
  })
  assert.equal(response.status, 403)
  assert.equal((response.body.error as { code: string }).code, 'ORIGIN_NOT_ALLOWED')
  assert.equal(response.headers.get('access-control-allow-origin'), null)

  const leads = await json(ctx.app, { path: '/api/v1/leads' })
  const emails = ((leads.body.data as { email: string }[]) ?? []).map((lead) => lead.email)
  assert.equal(emails.includes('cors-deny@example.com'), false)
})

test('requests without an Origin header are accepted', async () => {
  const response = await json(ctx.app, {
    method: 'POST',
    path: '/api/v1/project-inquiries',
    body: inquiryBody({ email: 'no-origin@example.com' }),
  })
  assert.equal(response.status, 201)
})

test('unknown API routes return a safe 404 contract', async () => {
  const response = await json(ctx.app, { path: '/api/v1/does-not-exist-either' })
  assert.equal(response.status, 404)
  assert.equal((response.body.error as { code: string }).code, 'NOT_FOUND')
  assert.equal('stack' in (response.body.error as object), false)
})

test('invalid JSON is rejected safely', async () => {
  const response = await raw(ctx.app, {
    method: 'POST',
    path: '/api/v1/project-inquiries',
    headers: { 'Content-Type': 'application/json' },
    body: '{"name":',
  })
  assert.equal(response.status, 400)
  assert.equal((response.body.error as { code: string }).code, 'INVALID_JSON')
})

test('unexpected fields, nulls, nested objects, and invalid enums are rejected', async () => {
  const extra = await json(ctx.app, {
    method: 'POST',
    path: '/api/v1/project-inquiries',
    body: inquiryBody({ extra: 'nope' }),
  })
  assert.equal(extra.status, 400)

  const nested = await json(ctx.app, {
    method: 'POST',
    path: '/api/v1/project-inquiries',
    body: inquiryBody({ name: { first: 'Ada' } }),
  })
  assert.equal(nested.status, 400)

  const nulled = await json(ctx.app, {
    method: 'POST',
    path: '/api/v1/project-inquiries',
    body: inquiryBody({ name: null }),
  })
  assert.equal(nulled.status, 400)

  const invalidEnum = await json(ctx.app, {
    method: 'POST',
    path: '/api/v1/project-inquiries',
    body: inquiryBody({ projectType: 'Espionage' }),
  })
  assert.equal(invalidEnum.status, 400)
  assert.equal((invalidEnum.body.error as { code: string }).code, 'VALIDATION_ERROR')
})

test('oversized JSON bodies are rejected', async () => {
  const response = await json(ctx.app, {
    method: 'POST',
    path: '/api/v1/project-inquiries',
    body: inquiryBody({ problem: 'x'.repeat(40_000) }),
  })
  assert.ok(response.status === 400 || response.status === 413)
  const code = (response.body.error as { code?: string } | undefined)?.code
  assert.ok(code === 'VALIDATION_ERROR' || code === 'PAYLOAD_TOO_LARGE')
})

test('javascript: sourceUrl and oversized strings are rejected', async () => {
  const scriptUrl = await json(ctx.app, {
    method: 'POST',
    path: '/api/v1/project-inquiries',
    body: inquiryBody({ sourceUrl: 'javascript:alert(1)' }),
  })
  assert.equal(scriptUrl.status, 400)

  const longName = await json(ctx.app, {
    method: 'POST',
    path: '/api/v1/project-inquiries',
    body: inquiryBody({ name: 'x'.repeat(201) }),
  })
  assert.equal(longName.status, 400)
})

test('malformed UUID and invalid lead status are rejected', async () => {
  const uuid = await json(ctx.app, { path: '/api/v1/leads/not-a-uuid' })
  assert.equal(uuid.status, 400)

  const created = await json(ctx.app, {
    method: 'POST',
    path: '/api/v1/leads',
    body: { name: 'Status Check', email: 'status-check@example.com', summary: 'Valid create.' },
  })
  const id = (created.body.data as { id: string }).id
  const patched = await json(ctx.app, {
    method: 'PATCH',
    path: `/api/v1/leads/${id}`,
    body: { status: 'HOT' },
  })
  assert.equal(patched.status, 400)
})

test('SQL-looking input is stored as text and does not alter query structure', async () => {
  const payload = "Ada'; DROP TABLE leads;--"
  const response = await json(ctx.app, {
    method: 'POST',
    path: '/api/v1/project-inquiries',
    body: inquiryBody({
      name: payload,
      email: 'sql-safe@example.com',
      problem: "1=1 OR '1'='1'",
    }),
  })
  assert.equal(response.status, 201)
  const leadId = (response.body.data as { leadId: string }).leadId
  const lead = await json(ctx.app, { path: `/api/v1/leads/${leadId}` })
  assert.equal((lead.body.data as { name: string }).name, payload)

  const tables = await ctx.pool.query<{ tablename: string }>(
    `SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename = 'leads'`,
  )
  assert.equal(tables.rows.length, 1)
})

test('honeypot submissions are rejected and not persisted', async () => {
  const response = await json(ctx.app, {
    method: 'POST',
    path: '/api/v1/project-inquiries',
    body: inquiryBody({ email: 'bot@example.com', website: 'https://spam.example' }),
  })
  assert.equal(response.status, 400)
  const leads = await json(ctx.app, { path: '/api/v1/leads' })
  const emails = ((leads.body.data as { email: string }[]) ?? []).map((lead) => lead.email)
  assert.equal(emails.includes('bot@example.com'), false)
})

test('production error handler hides internals', () => {
  const handler = errorHandler('production')
  let status = 0
  let payload: { error?: { message?: string } } = {}
  const res = {
    status(code: number) {
      status = code
      return this
    },
    json(body: { error?: { message?: string } }) {
      payload = body
      return this
    },
    setHeader() {
      return this
    },
  }
  handler(
    new Error('relation "leads" does not exist at /secret/path password=supersecret'),
    { requestId: '11111111-1111-4111-8111-111111111111', originalUrl: '/api/v1/leads', path: '/api/v1/leads' } as never,
    res as never,
    () => undefined,
  )
  assert.equal(status, 500)
  assert.equal(payload.error?.message, 'An unexpected error occurred.')
  assert.equal(JSON.stringify(payload).includes('password'), false)
  assert.equal(JSON.stringify(payload).includes('/secret/path'), false)
})

test('production config rejects wildcard CORS and public staff binds', () => {
  assert.throws(
    () =>
      loadConfig({
        NODE_ENV: 'production',
        DATABASE_URL: testDatabaseUrl,
        CORS_ORIGIN: '*',
        AUTH_SESSION_SECRET: TEST_SESSION_SECRET,
      }),
    /CORS_ORIGIN must not be \*/,
  )
  assert.throws(
    () =>
      loadConfig({
        NODE_ENV: 'production',
        DATABASE_URL: testDatabaseUrl,
        CORS_ORIGIN: 'https://superscience.tech',
        API_HOST: '0.0.0.0',
        STAFF_ROUTES_ENABLED: 'true',
        AUTH_SESSION_SECRET: TEST_SESSION_SECRET,
      }),
    /STAFF_ROUTES_ENABLED cannot be true/,
  )
})

test('staff routes are unavailable when disabled', async () => {
  const isolated = await createTestApp({ STAFF_ROUTES_ENABLED: 'false' }, { reset: false })
  try {
    const leads = await json(isolated.app, { path: '/api/v1/leads' })
    assert.equal(leads.status, 404)
    const companies = await json(isolated.app, { path: '/api/v1/companies' })
    assert.equal(companies.status, 404)
    const health = await json(isolated.app, { path: '/health' })
    assert.equal(health.status, 200)
    const inquiry = await json(isolated.app, {
      method: 'POST',
      path: '/api/v1/project-inquiries',
      body: inquiryBody({ email: 'public-only@example.com' }),
    })
    assert.equal(inquiry.status, 201)
  } finally {
    await isolated.pool.end()
  }
})

test('inquiry rate limiting returns 429', async () => {
  const isolated = await createTestApp({ CORS_ORIGIN: 'http://127.0.0.1:5173' }, { inquiryRateMax: 2, reset: false })
  try {
    const first = await json(isolated.app, {
      method: 'POST',
      path: '/api/v1/project-inquiries',
      body: inquiryBody({ email: 'rate-one@example.com' }),
    })
    const second = await json(isolated.app, {
      method: 'POST',
      path: '/api/v1/project-inquiries',
      body: inquiryBody({ email: 'rate-two@example.com' }),
    })
    const third = await json(isolated.app, {
      method: 'POST',
      path: '/api/v1/project-inquiries',
      body: inquiryBody({ email: 'rate-three@example.com' }),
    })
    assert.equal(first.status, 201)
    assert.equal(second.status, 201)
    assert.equal(third.status, 429)
    assert.equal((third.body.error as { code: string }).code, 'RATE_LIMITED')
    assert.ok(third.headers.get('retry-after'))
  } finally {
    await isolated.pool.end()
  }
})
