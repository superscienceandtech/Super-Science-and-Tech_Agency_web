import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { setClientUserStatus } from '../src/client/clientUserRepository.ts'
import { loadConfig } from '../src/config/env.ts'
import { ingestAgencyDocument, withdrawDocument } from '../src/portal/documentIngest.ts'
import { createDocument } from '../src/portal/documentService.ts'
import {
  TEST_CLIENT_COOKIE_NAME,
  TEST_CLIENT_PASSWORD,
  TEST_SESSION_SECRET,
  binary,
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

function pdfBytes() {
  return Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n')
}

async function createOrg(name: string, slug: string) {
  const response = await json(ctx.app, {
    method: 'POST',
    path: '/api/v1/organizations',
    body: { name, slug },
  })
  assert.equal(response.status, 201)
  return response.body.data as { id: string }
}

const orgA = await createOrg('Storage Org A', 'storage-org-a')
const orgB = await createOrg('Storage Org B', 'storage-org-b')

await createClientWithMembership(ctx.pool, env, {
  email: 'storage-member@example.com',
  password: TEST_CLIENT_PASSWORD,
  name: 'Storage Member',
  organizationId: orgA.id,
  role: 'CLIENT_MEMBER',
})
await createClientWithMembership(ctx.pool, env, {
  email: 'storage-viewer@example.com',
  password: TEST_CLIENT_PASSWORD,
  name: 'Storage Viewer',
  organizationId: orgA.id,
  role: 'CLIENT_VIEWER',
})
const noDocs = await createClientWithMembership(ctx.pool, env, {
  email: 'storage-nodocs@example.com',
  password: TEST_CLIENT_PASSWORD,
  name: 'No Docs',
  organizationId: orgA.id,
  role: 'CLIENT_VIEWER',
})
await ctx.pool.query(`
  INSERT INTO client_roles (id, key, name, description)
  VALUES ('30000000-0000-4000-8000-000000000099', 'CLIENT_NO_DOCS', 'No documents', 'Test role without document read')
`)
await ctx.pool.query(`
  INSERT INTO client_role_permissions (role_id, permission_id)
  SELECT '30000000-0000-4000-8000-000000000099', id
  FROM client_permissions
  WHERE key IN ('portal.profile.read', 'portal.organizations.read')
`)
await ctx.pool.query(`UPDATE client_user_organizations SET role_id = '30000000-0000-4000-8000-000000000099' WHERE client_user_id = $1`, [
  noDocs.id,
])
await createClientWithMembership(ctx.pool, env, {
  email: 'storage-b@example.com',
  password: TEST_CLIENT_PASSWORD,
  name: 'Storage B',
  organizationId: orgB.id,
  role: 'CLIENT_MEMBER',
})

const visible = await ingestAgencyDocument(ctx.pool, ctx.storage, {
  organizationId: orgA.id,
  name: 'Q2 brief.pdf',
  filename: 'Q2 brief.pdf',
  body: pdfBytes(),
  declaredMimeType: 'application/pdf',
  visibility: 'CLIENT',
  maxBytes: env.STORAGE_MAX_BYTES,
})
const internal = await ingestAgencyDocument(ctx.pool, ctx.storage, {
  organizationId: orgA.id,
  name: 'Internal cost.pdf',
  filename: 'cost.pdf',
  body: pdfBytes(),
  visibility: 'INTERNAL',
  maxBytes: env.STORAGE_MAX_BYTES,
})
const withdrawn = await ingestAgencyDocument(ctx.pool, ctx.storage, {
  organizationId: orgA.id,
  name: 'Old brief.pdf',
  filename: 'old.pdf',
  body: pdfBytes(),
  visibility: 'CLIENT',
  maxBytes: env.STORAGE_MAX_BYTES,
})
await withdrawDocument(ctx.pool, withdrawn.id)
const otherOrg = await ingestAgencyDocument(ctx.pool, ctx.storage, {
  organizationId: orgB.id,
  name: 'Org B.pdf',
  filename: 'b.pdf',
  body: pdfBytes(),
  visibility: 'CLIENT',
  maxBytes: env.STORAGE_MAX_BYTES,
})
const missingObject = await createDocument(ctx.pool, {
  organizationId: orgA.id,
  name: 'Ghost.pdf',
  mimeType: 'application/pdf',
  visibility: 'CLIENT',
  status: 'AVAILABLE',
})

async function loginClient(email: string) {
  const response = await json(ctx.app, {
    method: 'POST',
    path: '/api/v1/client/auth/login',
    body: { email, password: TEST_CLIENT_PASSWORD },
    cookie: '',
  })
  assert.equal(response.status, 200)
  const cookie = cookieFrom(response.headers, TEST_CLIENT_COOKIE_NAME)
  assert.ok(cookie)
  return cookie
}

const memberCookie = await loginClient('storage-member@example.com')
const viewerCookie = await loginClient('storage-viewer@example.com')
const noDocsCookie = await loginClient('storage-nodocs@example.com')
const orgBCookie = await loginClient('storage-b@example.com')

test('authorized clients can download client-visible documents as a stream', async () => {
  const response = await binary(ctx.app, {
    path: `/api/v1/client/documents/${visible.id}/download`,
    cookie: memberCookie,
  })
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('content-type'), 'application/pdf')
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff')
  assert.equal(response.headers.get('cache-control'), 'no-store')
  assert.match(response.headers.get('content-disposition') ?? '', /attachment; filename="/)
  assert.deepEqual(response.body, pdfBytes())
  assert.equal(response.text.includes(visible.storageKey ?? 'missing'), false)
  const viewer = await binary(ctx.app, {
    path: `/api/v1/client/documents/${visible.id}/download`,
    cookie: viewerCookie,
  })
  assert.equal(viewer.status, 200)
})

test('download authorization denies hidden, withdrawn, and cross-organization documents', async () => {
  const hidden = await binary(ctx.app, {
    path: `/api/v1/client/documents/${internal.id}/download`,
    cookie: memberCookie,
  })
  const retired = await binary(ctx.app, {
    path: `/api/v1/client/documents/${withdrawn.id}/download`,
    cookie: memberCookie,
  })
  const cross = await binary(ctx.app, {
    path: `/api/v1/client/documents/${otherOrg.id}/download`,
    cookie: memberCookie,
  })
  const spoof = await json(ctx.app, {
    path: `/api/v1/client/documents/${visible.id}/download?organizationId=${orgB.id}&storageKey=x&bucket=y`,
    cookie: memberCookie,
  })
  assert.equal(hidden.status, 404)
  assert.equal(retired.status, 404)
  assert.equal(cross.status, 404)
  assert.equal(spoof.status, 400)
  assert.equal(JSON.stringify(hidden).includes('storage_key'), false)
  assert.equal(JSON.stringify(hidden).includes('STORAGE_'), false)
})

test('document list and detail stay organization-scoped and omit storage internals', async () => {
  const listed = await json(ctx.app, { path: '/api/v1/client/documents', cookie: memberCookie })
  assert.equal(listed.status, 200)
  const ids = ((listed.body.data as Array<{ id: string }>) ?? []).map((row) => row.id)
  assert.ok(ids.includes(visible.id))
  assert.equal(ids.includes(internal.id), false)
  assert.equal(ids.includes(withdrawn.id), false)
  assert.equal(ids.includes(otherOrg.id), false)
  const serialized = JSON.stringify(listed.body)
  assert.equal(serialized.includes('storageKey'), false)
  assert.equal(serialized.includes('contentSha256'), false)
  assert.equal(serialized.includes('organizations/'), false)
  const detail = await json(ctx.app, { path: `/api/v1/client/documents/${visible.id}`, cookie: memberCookie })
  assert.equal(detail.status, 200)
  assert.equal((detail.body.data as { storageKey?: string }).storageKey, undefined)
  const internalDetail = await json(ctx.app, { path: `/api/v1/client/documents/${internal.id}`, cookie: memberCookie })
  const withdrawnDetail = await json(ctx.app, { path: `/api/v1/client/documents/${withdrawn.id}`, cookie: memberCookie })
  assert.equal(internalDetail.status, 404)
  assert.equal(withdrawnDetail.status, 404)
})

test('unauthenticated, staff, disabled, and missing-permission download attempts are blocked', async () => {
  const anon = await binary(ctx.app, { path: `/api/v1/client/documents/${visible.id}/download`, cookie: '' })
  const staff = await binary(ctx.app, { path: `/api/v1/client/documents/${visible.id}/download` })
  const clientOnCrm = await json(ctx.app, { path: '/api/v1/leads', cookie: memberCookie })
  const forbidden = await binary(ctx.app, {
    path: `/api/v1/client/documents/${visible.id}/download`,
    cookie: noDocsCookie,
  })
  assert.equal(anon.status, 401)
  assert.equal(staff.status, 401)
  assert.equal(clientOnCrm.status, 401)
  assert.equal(forbidden.status, 403)
  const staffUpload = await json(ctx.app, { method: 'POST', path: '/api/v1/staff/documents', body: { name: 'nope' } })
  assert.equal(staffUpload.status, 404)
  const me = await json(ctx.app, { path: '/api/v1/client/auth/me', cookie: memberCookie })
  const permissions = (me.body.data as { permissions: string[] }).permissions
  assert.ok(permissions.includes('portal.documents.read'))
  assert.equal(permissions.includes('portal.documents.upload'), false)
  assert.equal(permissions.includes('staff.users.manage'), false)
  const disabled = await createClientWithMembership(ctx.pool, env, {
    email: 'storage-disabled@example.com',
    password: TEST_CLIENT_PASSWORD,
    name: 'Disabled Storage',
    organizationId: orgA.id,
    role: 'CLIENT_MEMBER',
  })
  const cookie = await loginClient('storage-disabled@example.com')
  await setClientUserStatus(ctx.pool, disabled.id, 'DISABLED')
  const blocked = await binary(ctx.app, { path: `/api/v1/client/documents/${visible.id}/download`, cookie })
  assert.equal(blocked.status, 401)
  await ctx.pool.query(`UPDATE organizations SET status = 'DISABLED' WHERE id = $1`, [orgB.id])
  const disabledOrg = await binary(ctx.app, {
    path: `/api/v1/client/documents/${otherOrg.id}/download`,
    cookie: orgBCookie,
  })
  assert.equal(disabledOrg.status, 403)
  await ctx.pool.query(`UPDATE organizations SET status = 'ACTIVE' WHERE id = $1`, [orgB.id])
})

test('storage unavailability is distinct from authorization denial', async () => {
  const response = await binary(ctx.app, {
    path: `/api/v1/client/documents/${missingObject.id}/download`,
    cookie: memberCookie,
  })
  assert.equal(response.status, 503)
  const payload = JSON.parse(response.text) as { error?: { code?: string } }
  assert.equal(payload.error?.code, 'STORAGE_UNAVAILABLE')
  ctx.storage.failNext = true
  const failed = await binary(ctx.app, {
    path: `/api/v1/client/documents/${visible.id}/download`,
    cookie: memberCookie,
  })
  assert.equal(failed.status, 503)
})

test('public intake and staff CRM remain intact', async () => {
  const inquiry = await json(ctx.app, {
    method: 'POST',
    path: '/api/v1/project-inquiries',
    cookie: '',
    body: inquiryBody({ email: 'p8-intake@example.com' }),
  })
  assert.equal(inquiry.status, 201)
  const leads = await json(ctx.app, { path: '/api/v1/leads' })
  assert.equal(leads.status, 200)
  const portal = await json(ctx.app, { path: '/api/v1/client/projects', cookie: memberCookie })
  assert.equal(portal.status, 200)
})
