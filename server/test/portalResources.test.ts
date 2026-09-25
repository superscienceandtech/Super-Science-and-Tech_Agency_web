import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { setClientUserStatus } from '../src/client/clientUserRepository.ts'
import { loadConfig } from '../src/config/env.ts'
import { createDocument } from '../src/portal/documentService.ts'
import { createConversationRecord, createInternalMessage } from '../src/portal/messageService.ts'
import { createMilestone, createProject } from '../src/portal/projectService.ts'
import {
  TEST_CLIENT_COOKIE_NAME,
  TEST_CLIENT_PASSWORD,
  TEST_SESSION_SECRET,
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
  return response.body.data as { id: string }
}

const orgA = await createOrg('Portal Org A', 'portal-org-a')
const orgB = await createOrg('Portal Org B', 'portal-org-b')

await createClientWithMembership(ctx.pool, env, {
  email: 'portal-viewer@example.com',
  password: TEST_CLIENT_PASSWORD,
  name: 'Portal Viewer',
  organizationId: orgA.id,
  role: 'CLIENT_VIEWER',
})
await createClientWithMembership(ctx.pool, env, {
  email: 'portal-member@example.com',
  password: TEST_CLIENT_PASSWORD,
  name: 'Portal Member',
  organizationId: orgA.id,
  role: 'CLIENT_MEMBER',
})
await createClientWithMembership(ctx.pool, env, {
  email: 'portal-admin@example.com',
  password: TEST_CLIENT_PASSWORD,
  name: 'Portal Admin',
  organizationId: orgA.id,
  role: 'CLIENT_ADMIN',
})
const orgBMember = await createClientWithMembership(ctx.pool, env, {
  email: 'portal-b@example.com',
  password: TEST_CLIENT_PASSWORD,
  name: 'Portal B',
  organizationId: orgB.id,
  role: 'CLIENT_MEMBER',
})

const projectA = await createProject(ctx.pool, {
  organizationId: orgA.id,
  name: 'Alpha Build',
  slug: 'alpha-build',
  description: 'First client-visible project.',
  status: 'ACTIVE',
})
const projectB = await createProject(ctx.pool, {
  organizationId: orgB.id,
  name: 'Beta Build',
  slug: 'beta-build',
  description: 'Other organization project.',
  status: 'ACTIVE',
})
await createMilestone(ctx.pool, {
  projectId: projectA.id,
  title: 'Discovery',
  description: 'Frame the work.',
  position: 1,
  status: 'COMPLETED',
})
await createMilestone(ctx.pool, {
  projectId: projectB.id,
  title: 'Secret milestone',
  position: 1,
})

const visibleDoc = await createDocument(ctx.pool, {
  organizationId: orgA.id,
  projectId: projectA.id,
  name: 'Kickoff brief',
  description: 'Shared with the client.',
  mimeType: 'application/pdf',
  sizeBytes: 1200,
  storageKey: 'internal/not-for-clients/alpha.pdf',
  visibility: 'CLIENT',
})
const internalDoc = await createDocument(ctx.pool, {
  organizationId: orgA.id,
  name: 'Internal estimate',
  visibility: 'INTERNAL',
  storageKey: 'internal/cost.xlsx',
})
const docB = await createDocument(ctx.pool, {
  organizationId: orgB.id,
  name: 'Org B file',
  visibility: 'CLIENT',
})

const conversationA = await createConversationRecord(ctx.pool, {
  organizationId: orgA.id,
  subject: 'Kickoff questions',
})
const conversationB = await createConversationRecord(ctx.pool, {
  organizationId: orgB.id,
  subject: 'Other org thread',
})
await createInternalMessage(ctx.pool, {
  conversationId: conversationA.id,
  senderType: 'STAFF',
  senderId: '11111111-1111-4111-8111-111111111111',
  body: 'Welcome. This note is from the agency.',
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

const viewerCookie = await loginClient('portal-viewer@example.com')
const memberCookie = await loginClient('portal-member@example.com')
const adminCookie = await loginClient('portal-admin@example.com')
const orgBCookie = await loginClient('portal-b@example.com')

function ids(body: Record<string, unknown>) {
  return ((body.data as Array<{ id: string }>) ?? []).map((row) => row.id)
}

test('authorized clients can list and read their organization projects', async () => {
  const listed = await json(ctx.app, { path: '/api/v1/client/projects', cookie: memberCookie })
  assert.equal(listed.status, 200)
  assert.ok(ids(listed.body).includes(projectA.id))
  assert.equal(ids(listed.body).includes(projectB.id), false)
  assert.equal((listed.body.meta as { total: number }).total, 1)
  const detail = await json(ctx.app, { path: `/api/v1/client/projects/${projectA.id}`, cookie: memberCookie })
  assert.equal(detail.status, 200)
  const data = detail.body.data as { name: string; milestoneCount: number; organizationId?: string }
  assert.equal(data.name, 'Alpha Build')
  assert.equal(data.milestoneCount, 1)
  assert.equal(data.organizationId, undefined)
})

test('cross-organization project access is 404 and query spoofing cannot widen scope', async () => {
  const hidden = await json(ctx.app, { path: `/api/v1/client/projects/${projectB.id}`, cookie: memberCookie })
  assert.equal(hidden.status, 404)
  const spoof = await json(ctx.app, {
    path: `/api/v1/client/projects?organizationId=${orgB.id}`,
    cookie: memberCookie,
  })
  assert.equal(spoof.status, 400)
  const malformed = await json(ctx.app, { path: '/api/v1/client/projects/not-a-uuid', cookie: memberCookie })
  assert.equal(malformed.status, 400)
  const missing = await json(ctx.app, {
    path: '/api/v1/client/projects/11111111-1111-4111-8111-111111111111',
    cookie: memberCookie,
  })
  assert.equal(missing.status, 404)
})

test('milestones require the parent project organization', async () => {
  const listed = await json(ctx.app, {
    path: `/api/v1/client/projects/${projectA.id}/milestones`,
    cookie: memberCookie,
  })
  assert.equal(listed.status, 200)
  assert.equal(((listed.body.data as Array<{ title: string }>) ?? [])[0]?.title, 'Discovery')
  const cross = await json(ctx.app, {
    path: `/api/v1/client/projects/${projectB.id}/milestones`,
    cookie: memberCookie,
  })
  assert.equal(cross.status, 404)
})

test('only client-visible documents are returned', async () => {
  const listed = await json(ctx.app, { path: '/api/v1/client/documents', cookie: memberCookie })
  assert.equal(listed.status, 200)
  assert.ok(ids(listed.body).includes(visibleDoc.id))
  assert.equal(ids(listed.body).includes(internalDoc.id), false)
  assert.equal(ids(listed.body).includes(docB.id), false)
  const serialized = JSON.stringify(listed.body)
  assert.equal(serialized.includes('storageKey'), false)
  assert.equal(serialized.includes('internal/not-for-clients'), false)
  const detail = await json(ctx.app, { path: `/api/v1/client/documents/${visibleDoc.id}`, cookie: memberCookie })
  assert.equal(detail.status, 200)
  assert.equal((detail.body.data as { storageKey?: string }).storageKey, undefined)
  const internal = await json(ctx.app, { path: `/api/v1/client/documents/${internalDoc.id}`, cookie: memberCookie })
  assert.equal(internal.status, 404)
  const cross = await json(ctx.app, { path: `/api/v1/client/documents/${docB.id}`, cookie: memberCookie })
  assert.equal(cross.status, 404)
  const filter = await json(ctx.app, {
    path: `/api/v1/client/documents?projectId=${projectB.id}`,
    cookie: memberCookie,
  })
  assert.equal(filter.status, 200)
  assert.deepEqual(filter.body.data, [])
})

test('conversations are organization-scoped and sender identity is server-derived', async () => {
  const listed = await json(ctx.app, { path: '/api/v1/client/messages/conversations', cookie: memberCookie })
  assert.equal(listed.status, 200)
  assert.ok(ids(listed.body).includes(conversationA.id))
  assert.equal(ids(listed.body).includes(conversationB.id), false)
  const detail = await json(ctx.app, {
    path: `/api/v1/client/messages/conversations/${conversationA.id}`,
    cookie: memberCookie,
  })
  assert.equal(detail.status, 200)
  const messages = (detail.body.data as { messages: Array<{ senderType: string; senderId?: string }> }).messages
  assert.equal(messages[0]?.senderType, 'STAFF')
  assert.equal(messages[0]?.senderId, undefined)
  const cross = await json(ctx.app, {
    path: `/api/v1/client/messages/conversations/${conversationB.id}`,
    cookie: memberCookie,
  })
  assert.equal(cross.status, 404)
  const created = await json(ctx.app, {
    method: 'POST',
    path: `/api/v1/client/messages/conversations/${conversationA.id}/messages`,
    body: {
      body: 'Client follow-up.',
      senderType: 'STAFF',
      senderId: orgBMember.id,
      organizationId: orgB.id,
    },
    cookie: memberCookie,
  })
  assert.equal(created.status, 400)
  const valid = await json(ctx.app, {
    method: 'POST',
    path: `/api/v1/client/messages/conversations/${conversationA.id}/messages`,
    body: { body: 'Client follow-up.' },
    cookie: memberCookie,
  })
  assert.equal(valid.status, 201)
  assert.equal((valid.body.data as { senderType: string }).senderType, 'CLIENT')
  assert.equal((valid.body.data as { senderId?: string }).senderId, undefined)
  const crossWrite = await json(ctx.app, {
    method: 'POST',
    path: `/api/v1/client/messages/conversations/${conversationB.id}/messages`,
    body: { body: 'Should not land.' },
    cookie: memberCookie,
  })
  assert.equal(crossWrite.status, 404)
  const empty = await json(ctx.app, {
    method: 'POST',
    path: `/api/v1/client/messages/conversations/${conversationA.id}/messages`,
    body: { body: '   ' },
    cookie: memberCookie,
  })
  assert.equal(empty.status, 400)
  const oversized = await json(ctx.app, {
    method: 'POST',
    path: `/api/v1/client/messages/conversations/${conversationA.id}/messages`,
    body: { body: 'x'.repeat(10_001) },
    cookie: memberCookie,
  })
  assert.equal(oversized.status, 400)
})

test('client roles keep portal permissions and no staff capabilities', async () => {
  const viewerProjects = await json(ctx.app, { path: '/api/v1/client/projects', cookie: viewerCookie })
  const viewerWrite = await json(ctx.app, {
    method: 'POST',
    path: `/api/v1/client/messages/conversations/${conversationA.id}/messages`,
    body: { body: 'Viewer should not post.' },
    cookie: viewerCookie,
  })
  const adminWrite = await json(ctx.app, {
    method: 'POST',
    path: '/api/v1/client/messages/conversations',
    body: { subject: 'Admin thread' },
    cookie: adminCookie,
  })
  assert.equal(viewerProjects.status, 200)
  assert.equal(viewerWrite.status, 403)
  assert.equal(adminWrite.status, 201)
  const me = await json(ctx.app, { path: '/api/v1/client/auth/me', cookie: adminCookie })
  const permissions = (me.body.data as { permissions: string[] }).permissions
  assert.ok(permissions.includes('portal.projects.read'))
  assert.ok(permissions.includes('portal.documents.read'))
  assert.ok(permissions.includes('portal.messages.create'))
  assert.equal(permissions.includes('crm.leads.read'), false)
  assert.equal(permissions.includes('staff.users.manage'), false)
})

test('unauthenticated, staff, disabled client, and disabled organization are blocked', async () => {
  const anon = await json(ctx.app, { path: '/api/v1/client/projects', cookie: '' })
  assert.equal(anon.status, 401)
  const staff = await json(ctx.app, { path: '/api/v1/client/projects' })
  assert.equal(staff.status, 401)
  const clientOnCrm = await json(ctx.app, { path: '/api/v1/leads', cookie: memberCookie })
  assert.equal(clientOnCrm.status, 401)
  const disabled = await createClientWithMembership(ctx.pool, env, {
    email: 'portal-disabled@example.com',
    password: TEST_CLIENT_PASSWORD,
    name: 'Disabled Portal',
    organizationId: orgA.id,
    role: 'CLIENT_MEMBER',
  })
  const cookie = await loginClient('portal-disabled@example.com')
  await setClientUserStatus(ctx.pool, disabled.id, 'DISABLED')
  const blocked = await json(ctx.app, { path: '/api/v1/client/projects', cookie })
  assert.equal(blocked.status, 401)
  await ctx.pool.query(`UPDATE organizations SET status = 'DISABLED' WHERE id = $1`, [orgB.id])
  const disabledOrg = await json(ctx.app, { path: '/api/v1/client/projects', cookie: orgBCookie })
  assert.equal(disabledOrg.status, 403)
  await ctx.pool.query(`UPDATE organizations SET status = 'ACTIVE' WHERE id = $1`, [orgB.id])
})

test('public intake and staff CRM remain intact', async () => {
  const inquiry = await json(ctx.app, {
    method: 'POST',
    path: '/api/v1/project-inquiries',
    cookie: '',
    body: inquiryBody({ email: 'p7-intake@example.com' }),
  })
  assert.equal(inquiry.status, 201)
  const leads = await json(ctx.app, { path: '/api/v1/leads' })
  assert.equal(leads.status, 200)
})
