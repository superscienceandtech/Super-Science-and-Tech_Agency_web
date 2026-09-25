import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { assignClientOrganization } from '../src/client/clientAuthService.ts'
import { takeCapturedPasswordResets } from '../src/client/passwordResetDelivery.ts'
import { base32Decode, currentTotp } from '../src/client/totp.ts'
import { loadConfig } from '../src/config/env.ts'
import { insertOrganization } from '../src/repositories/organizationRepository.ts'
import { insertMilestone, insertProject } from '../src/portal/projectRepository.ts'
import { createStorageProvider } from '../src/storage/factory.ts'
import { S3StorageProvider } from '../src/storage/s3Provider.ts'
import { ingestAgencyDocument } from '../src/portal/documentIngest.ts'
import {
  TEST_CLIENT_COOKIE_NAME,
  TEST_CLIENT_PASSWORD,
  TEST_SESSION_SECRET,
  binary,
  cookieFrom,
  createClientWithMembership,
  createTestApp,
  json,
  testDatabaseUrl,
} from './helpers.ts'

const ctx = await createTestApp({ STORAGE_MAX_BYTES: '128' })
after(async () => {
  await ctx.pool.end()
})

const env = loadConfig({
  NODE_ENV: 'test',
  DATABASE_URL: testDatabaseUrl,
  CORS_ORIGIN: 'http://127.0.0.1:5173',
  AUTH_SESSION_SECRET: TEST_SESSION_SECRET,
  AUTH_COOKIE_SECURE: 'false',
  STORAGE_MAX_BYTES: '128',
})

async function createOrg(name: string, slug: string, status: 'ACTIVE' | 'DISABLED' = 'ACTIVE') {
  if (status === 'DISABLED') return insertOrganization(ctx.pool, { name, slug, status })
  const response = await json(ctx.app, { method: 'POST', path: '/api/v1/organizations', body: { name, slug } })
  assert.equal(response.status, 201)
  return response.body.data as { id: string }
}

async function clientCookie(email: string) {
  const response = await json(ctx.app, {
    method: 'POST',
    path: '/api/v1/client/auth/login',
    cookie: '',
    body: { email, password: TEST_CLIENT_PASSWORD },
  })
  assert.equal(response.status, 200)
  return cookieFrom(response.headers, TEST_CLIENT_COOKIE_NAME) ?? ''
}

function pdf() {
  return Buffer.from('%PDF-1.4\nfixture\n')
}

function multipart(file: { name: string; type: string; body: Buffer }, fields: Record<string, string> = {}) {
  const boundary = '----sstportal'
  const chunks: Buffer[] = []
  for (const [key, value] of Object.entries(fields)) {
    chunks.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${key}"\r\n\r\n${value}\r\n`))
  }
  chunks.push(
    Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${file.name}"\r\nContent-Type: ${file.type}\r\n\r\n`,
    ),
  )
  chunks.push(file.body)
  chunks.push(Buffer.from(`\r\n--${boundary}--\r\n`))
  return { body: Buffer.concat(chunks), contentType: `multipart/form-data; boundary=${boundary}` }
}

async function upload(cookie: string, file: { name: string; type: string; body: Buffer }, fields: Record<string, string> = {}) {
  const { createServer } = await import('node:http')
  const server = createServer(ctx.app)
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('No test server address')
  const form = multipart(file, fields)
  try {
    const response = await fetch(`http://127.0.0.1:${address.port}/api/v1/client/documents`, {
      method: 'POST',
      headers: {
        'Content-Type': form.contentType,
        Accept: 'application/json',
        Cookie: cookie,
      },
      body: form.body,
    })
    const text = await response.text()
    return { status: response.status, body: text ? (JSON.parse(text) as Record<string, unknown>) : {} }
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())))
  }
}

const alpha = await createOrg('QA Alpha', 'qa-alpha-test')
const beta = await createOrg('QA Beta', 'qa-beta-test')
const disabled = await createOrg('QA Disabled', 'qa-disabled-test', 'DISABLED')
const member = await createClientWithMembership(ctx.pool, env, {
  email: 'qa-multi-org@example.test',
  password: TEST_CLIENT_PASSWORD,
  name: 'QA Multi Org',
  organizationId: alpha.id,
  role: 'CLIENT_MEMBER',
})
await assignClientOrganization(ctx.pool, { clientUserId: member.id, organizationId: beta.id, roleKey: 'CLIENT_MEMBER' })
await assignClientOrganization(ctx.pool, { clientUserId: member.id, organizationId: disabled.id, roleKey: 'CLIENT_VIEWER' })
await createClientWithMembership(ctx.pool, env, {
  email: 'qa-viewer@example.test',
  password: TEST_CLIENT_PASSWORD,
  name: 'QA Viewer',
  organizationId: alpha.id,
  role: 'CLIENT_VIEWER',
})

const alphaProject = await insertProject(ctx.pool, {
  organizationId: alpha.id,
  name: 'Alpha Build',
  slug: 'alpha-build',
  description: 'Alpha fixture.',
  status: 'ACTIVE',
})
await insertMilestone(ctx.pool, {
  projectId: alphaProject.id,
  title: 'Discovery',
  description: 'Planned discovery milestone.',
  status: 'PLANNED',
  position: 1,
  dueAt: '2026-10-15T00:00:00.000Z',
})
await insertMilestone(ctx.pool, {
  projectId: alphaProject.id,
  title: 'Build',
  description: 'Active build milestone.',
  status: 'ACTIVE',
  position: 2,
  dueAt: '2026-11-01T00:00:00.000Z',
})
await insertMilestone(ctx.pool, {
  projectId: alphaProject.id,
  title: 'Review',
  description: 'Completed review milestone.',
  status: 'COMPLETED',
  position: 3,
  completedAt: '2026-09-01T00:00:00.000Z',
})
await insertMilestone(ctx.pool, {
  projectId: alphaProject.id,
  title: 'Retired spike',
  description: 'Cancelled spike.',
  status: 'CANCELLED',
  position: 4,
})
const betaProject = await insertProject(ctx.pool, {
  organizationId: beta.id,
  name: 'Beta Scope',
  slug: 'beta-scope',
  description: 'Beta fixture with no milestones.',
  status: 'PLANNED',
})

async function switchTo(cookie: string, organizationId: string) {
  const response = await json(ctx.app, {
    method: 'POST',
    path: '/api/v1/client/auth/organization',
    cookie,
    body: { organizationId },
  })
  assert.equal(response.status, 204)
}

test('multi-organization switching does not leak the previous organization', async () => {
  const cookie = await clientCookie('qa-multi-org@example.test')
  const me = await json(ctx.app, { path: '/api/v1/client/auth/me', cookie })
  const data = me.body.data as { activeOrganization: { id: string } | null; organizations: unknown[] }
  assert.equal(data.organizations.length >= 2, true)
  await switchTo(cookie, alpha.id)
  const alphaProjects = await json(ctx.app, { path: '/api/v1/client/projects', cookie })
  assert.match(JSON.stringify(alphaProjects.body), /Alpha Build/)
  assert.equal(JSON.stringify(alphaProjects.body).includes('Beta Scope'), false)
  const milestones = await json(ctx.app, { path: `/api/v1/client/projects/${alphaProject.id}/milestones`, cookie })
  const rows = (milestones.body.data as Array<{ title: string; status: string; dueAt: string | null; completedAt: string | null }>)
  assert.deepEqual(
    rows.map((row) => row.status),
    ['PLANNED', 'ACTIVE', 'COMPLETED', 'CANCELLED'],
  )
  assert.equal(rows.find((row) => row.status === 'COMPLETED')?.completedAt != null, true)
  assert.equal(rows.find((row) => row.status === 'PLANNED')?.dueAt != null, true)
  await switchTo(cookie, beta.id)
  const betaProjects = await json(ctx.app, { path: '/api/v1/client/projects', cookie })
  assert.match(JSON.stringify(betaProjects.body), /Beta Scope/)
  assert.equal(JSON.stringify(betaProjects.body).includes('Alpha Build'), false)
  const stale = await json(ctx.app, { path: `/api/v1/client/projects/${alphaProject.id}`, cookie })
  assert.equal(stale.status, 404)
  const emptyMilestones = await json(ctx.app, { path: `/api/v1/client/projects/${betaProject.id}/milestones`, cookie })
  assert.deepEqual(emptyMilestones.body.data, [])
  const spoof = await json(ctx.app, {
    path: `/api/v1/client/documents?organizationId=${alpha.id}`,
    cookie,
  })
  assert.equal(spoof.status, 400)
  const disabledSwitch = await json(ctx.app, {
    method: 'POST',
    path: '/api/v1/client/auth/organization',
    cookie,
    body: { organizationId: disabled.id },
  })
  assert.equal(disabledSwitch.status, 400)
  const stranger = await json(ctx.app, {
    method: 'POST',
    path: '/api/v1/client/auth/organization',
    cookie,
    body: { organizationId: '99999999-9999-4999-8999-999999999999' },
  })
  assert.equal(stranger.status, 400)
})

test('client upload is permissioned and does not return storage internals', async () => {
  const memberCookie = await clientCookie('qa-multi-org@example.test')
  await switchTo(memberCookie, alpha.id)
  const viewerCookie = await clientCookie('qa-viewer@example.test')
  const denied = await upload(viewerCookie, { name: 'note.pdf', type: 'application/pdf', body: pdf() })
  assert.equal(denied.status, 403)
  const created = await upload(memberCookie, { name: 'alpha.pdf', type: 'application/pdf', body: pdf() }, { name: 'Alpha upload' })
  assert.equal(created.status, 201)
  const payload = JSON.stringify(created.body)
  assert.equal(payload.includes('storageKey'), false)
  assert.equal(payload.includes('storage_key'), false)
  assert.equal(payload.includes('bucket'), false)
  const html = await upload(memberCookie, {
    name: 'page.html',
    type: 'text/html',
    body: Buffer.from('<html></html>'),
  })
  assert.equal(html.status, 400)
  const empty = await upload(memberCookie, { name: 'empty.pdf', type: 'application/pdf', body: Buffer.alloc(0) })
  assert.equal(empty.status, 400)
  const mismatch = await upload(memberCookie, { name: 'fake.pdf', type: 'application/pdf', body: Buffer.from('not a pdf') })
  assert.equal(mismatch.status, 400)
  const oversized = await upload(memberCookie, {
    name: 'big.pdf',
    type: 'application/pdf',
    body: Buffer.concat([pdf(), Buffer.alloc(200, 0x20)]),
  })
  assert.equal(oversized.status, 400)
  ctx.storage.failNext = true
  const failed = await upload(memberCookie, { name: 'fail.pdf', type: 'application/pdf', body: pdf() })
  assert.equal(failed.status, 503)
  const forbiddenField = await upload(
    memberCookie,
    { name: 'owned.pdf', type: 'application/pdf', body: pdf() },
    { organizationId: beta.id },
  )
  assert.equal(forbiddenField.status, 400)
  const documentId = (created.body.data as { id: string }).id
  const downloaded = await binary(ctx.app, { path: `/api/v1/client/documents/${documentId}/download`, cookie: memberCookie })
  assert.equal(downloaded.status, 200)
  assert.equal(downloaded.text.includes('storageKey'), false)
})

test('a failed document insert removes the uploaded object', async () => {
  const before = new Set(await ctx.storage.listKeys())
  const failingPool = {
    query(sql: string, params?: unknown[]) {
      if (/INSERT INTO client_documents/i.test(sql)) throw new Error('forced persist failure')
      return ctx.pool.query(sql, params)
    },
  }
  await assert.rejects(
    () =>
      ingestAgencyDocument(failingPool as never, ctx.storage, {
        organizationId: alpha.id,
        name: 'Cleanup',
        filename: 'cleanup.pdf',
        body: pdf(),
        declaredMimeType: 'application/pdf',
        visibility: 'CLIENT',
        maxBytes: 128,
      }),
    /forced persist failure/,
  )
  const after = await ctx.storage.listKeys()
  assert.deepEqual(after.filter((key) => !before.has(key)), [])
})

test('password reset hides account existence and revokes sessions', async () => {
  takeCapturedPasswordResets()
  const unknown = await json(ctx.app, {
    method: 'POST',
    path: '/api/v1/client/auth/password-reset/request',
    cookie: '',
    body: { email: 'missing@example.test' },
  })
  const known = await json(ctx.app, {
    method: 'POST',
    path: '/api/v1/client/auth/password-reset/request',
    cookie: '',
    body: { email: 'qa-viewer@example.test' },
  })
  assert.equal(unknown.status, 200)
  assert.equal(known.status, 200)
  assert.equal(JSON.stringify(unknown.body), JSON.stringify(known.body))
  const captured = takeCapturedPasswordResets()
  assert.equal(captured.length, 1)
  const stored = await ctx.pool.query<{ token_hash: string }>('SELECT token_hash FROM client_password_resets')
  assert.equal(stored.rows.some((row) => row.token_hash === captured[0].token), false)
  const cookie = await clientCookie('qa-viewer@example.test')
  const confirm = await json(ctx.app, {
    method: 'POST',
    path: '/api/v1/client/auth/password-reset/confirm',
    cookie: '',
    body: { token: captured[0].token, password: 'replacement-passphrase' },
  })
  assert.equal(confirm.status, 204)
  const reuse = await json(ctx.app, {
    method: 'POST',
    path: '/api/v1/client/auth/password-reset/confirm',
    cookie: '',
    body: { token: captured[0].token, password: 'another-passphrase-1' },
  })
  assert.equal(reuse.status, 400)
  const expiredRequest = await json(ctx.app, {
    method: 'POST',
    path: '/api/v1/client/auth/password-reset/request',
    cookie: '',
    body: { email: 'qa-viewer@example.test' },
  })
  assert.equal(expiredRequest.status, 200)
  const second = takeCapturedPasswordResets()[0]
  await ctx.pool.query(`UPDATE client_password_resets SET expires_at = now() - interval '1 minute' WHERE used_at IS NULL`)
  const expired = await json(ctx.app, {
    method: 'POST',
    path: '/api/v1/client/auth/password-reset/confirm',
    cookie: '',
    body: { token: second.token, password: 'another-passphrase-1' },
  })
  assert.equal(expired.status, 400)
  const me = await json(ctx.app, { path: '/api/v1/client/auth/me', cookie })
  assert.equal(me.status, 401)
})

test('MFA setup, login challenge, and one-time recovery codes', async () => {
  const cookie = await clientCookie('qa-multi-org@example.test')
  const bad = await json(ctx.app, {
    method: 'POST',
    path: '/api/v1/client/auth/mfa/enable',
    cookie,
    body: { code: '000000' },
  })
  assert.equal(bad.status, 400)
  const setup = await json(ctx.app, { method: 'POST', path: '/api/v1/client/auth/mfa/setup', cookie, body: {} })
  assert.equal(setup.status, 200)
  const manualKey = (setup.body.data as { manualKey: string }).manualKey
  const code = currentTotp(base32Decode(manualKey))
  const enabled = await json(ctx.app, {
    method: 'POST',
    path: '/api/v1/client/auth/mfa/enable',
    cookie,
    body: { code },
  })
  assert.equal(enabled.status, 200)
  const recovery = (enabled.body.data as { recoveryCodes: string[] }).recoveryCodes
  assert.equal(recovery.length, 8)
  const storedSecrets = await ctx.pool.query<{ enabled_secret_ciphertext: string }>('SELECT enabled_secret_ciphertext FROM client_mfa')
  assert.equal(storedSecrets.rows[0].enabled_secret_ciphertext.includes(manualKey), false)
  await json(ctx.app, { method: 'POST', path: '/api/v1/client/auth/logout', cookie })
  const challenged = await json(ctx.app, {
    method: 'POST',
    path: '/api/v1/client/auth/login',
    cookie: '',
    body: { email: 'qa-multi-org@example.test', password: TEST_CLIENT_PASSWORD },
  })
  assert.equal((challenged.body.data as { mfaRequired?: boolean }).mfaRequired, true)
  assert.equal(cookieFrom(challenged.headers, TEST_CLIENT_COOKIE_NAME), undefined)
  const mfaCookie = cookieFrom(challenged.headers, 'sst_client_mfa') ?? ''
  const verified = await json(ctx.app, {
    method: 'POST',
    path: '/api/v1/client/auth/mfa/verify',
    cookie: mfaCookie,
    body: { code: recovery[0] },
  })
  assert.equal(verified.status, 200)
  const again = await json(ctx.app, {
    method: 'POST',
    path: '/api/v1/client/auth/login',
    cookie: '',
    body: { email: 'qa-multi-org@example.test', password: TEST_CLIENT_PASSWORD },
  })
  const secondCookie = cookieFrom(again.headers, 'sst_client_mfa') ?? ''
  const reused = await json(ctx.app, {
    method: 'POST',
    path: '/api/v1/client/auth/mfa/verify',
    cookie: secondCookie,
    body: { code: recovery[0] },
  })
  assert.equal(reused.status, 401)
})

test('audit rows record security events without secrets', async () => {
  await json(ctx.app, {
    method: 'POST',
    path: '/api/v1/client/auth/login',
    cookie: '',
    body: { email: 'qa-multi-org@example.test', password: 'not-the-password' },
  })
  const rows = await ctx.pool.query<{ action: string; metadata: unknown }>(
    'SELECT action, metadata FROM security_audit_events',
  )
  const actions = new Set(rows.rows.map((row) => row.action))
  for (const action of [
    'CLIENT_LOGIN_SUCCESS',
    'CLIENT_LOGIN_FAILURE',
    'CLIENT_PASSWORD_RESET_REQUESTED',
    'CLIENT_PASSWORD_RESET_COMPLETED',
    'CLIENT_MFA_ENABLED',
    'CLIENT_MFA_FAILURE',
    'CLIENT_ORGANIZATION_SWITCH',
    'CLIENT_DOCUMENT_UPLOADED',
    'CLIENT_DOCUMENT_DOWNLOADED',
  ]) {
    assert.equal(actions.has(action), true, action)
  }
  const metadata = JSON.stringify(rows.rows.map((row) => row.metadata))
  assert.equal(/password|token|secret|recovery|storage_key|storageKey|bucket/i.test(metadata), false)
  assert.equal(metadata.includes('not-the-password'), false)
  assert.equal(metadata.includes(TEST_CLIENT_PASSWORD), false)
})

test('production storage does not fall back to memory or local', () => {
  const production = loadConfig({
    NODE_ENV: 'production',
    DATABASE_URL: testDatabaseUrl,
    CORS_ORIGIN: 'https://superscience.tech',
    API_HOST: '127.0.0.1',
    AUTH_SESSION_SECRET: TEST_SESSION_SECRET,
    STAFF_ROUTES_ENABLED: 'false',
  })
  assert.equal(production.STORAGE_PROVIDER, 's3')
  assert.throws(() => createStorageProvider(production), /STORAGE_BUCKET/)
  assert.throws(
    () =>
      new S3StorageProvider({
        bucket: 'private',
        region: 'us-east-1',
        endpoint: 'http://storage.internal',
        accessKeyId: 'key',
        secretAccessKey: 'secret',
      }),
    /TLS/,
  )
})

test('staff session cookie does not authenticate the client portal', async () => {
  const staff = await json(ctx.app, { path: '/api/v1/client/auth/me' })
  assert.equal(staff.status, 401)
})
