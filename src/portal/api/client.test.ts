import assert from 'node:assert/strict'
import { test } from 'node:test'
import { apiUrl, getApiOrigin, portalRequest } from './client.ts'
import { createConversationPayload, createMessagePayload, validateMessageBody, validateSubject } from '../lib/messageDraft.ts'
import { loginPath, safePortalReturnPath } from '../auth/paths.ts'
import { canCreateMessages, hasPermission } from '../lib/permissions.ts'
import { messageForStatus } from '../lib/errors.ts'
import type { ClientSessionView } from '../types.ts'

test('portal API uses credentials and never writes session tokens to browser storage', async () => {
  const calls: Array<{ url: string; init: RequestInit }> = []
  const fetchFn: typeof fetch = async (input, init) => {
    calls.push({ url: String(input), init: init ?? {} })
    return new Response(JSON.stringify({ data: { id: '1' } }), { status: 200 })
  }
  await portalRequest('/api/v1/client/auth/me', { fetchFn })
  assert.equal(calls[0]?.init.credentials, 'include')
  if (typeof localStorage !== 'undefined') {
    assert.equal(localStorage.getItem('sst_client_session'), null)
  }
  if (typeof sessionStorage !== 'undefined') {
    assert.equal(sessionStorage.getItem('sst_client_session'), null)
  }
})

test('portal API maps 401 and staff-unusable client routes without leaking internals', async () => {
  const fetchFn: typeof fetch = async () =>
    new Response(JSON.stringify({ error: { code: 'UNAUTHENTICATED', message: 'Authentication is required.' } }), {
      status: 401,
    })
  await assert.rejects(() => portalRequest('/api/v1/client/auth/me', { fetchFn }), /session has expired/)
})

test('download and storage failures stay user-safe', async () => {
  assert.match(messageForStatus(503, 'STORAGE_UNAVAILABLE', 'ECONNREFUSED postgres'), /temporarily unavailable/)
  assert.match(messageForStatus(404, 'NOT_FOUND'), /not available/)
  assert.match(messageForStatus(403, 'FORBIDDEN'), /permission/)
  assert.equal(messageForStatus(500, 'INTERNAL', 'stack at /secret/path').includes('/secret/path'), false)
})

test('message payloads never include spoofable identity fields', () => {
  const message = createMessagePayload('  Hello team.  ')
  assert.deepEqual(message, { body: 'Hello team.' })
  assert.equal('senderType' in message, false)
  assert.equal('senderId' in message, false)
  assert.equal('organizationId' in message, false)
  const conversation = createConversationPayload(' Kickoff ')
  assert.deepEqual(conversation, { subject: 'Kickoff' })
  assert.equal('organizationId' in conversation, false)
  assert.ok(validateMessageBody('   '))
  assert.ok(validateMessageBody('x'.repeat(10_001)))
  assert.equal(validateMessageBody('Ready.'), undefined)
  assert.ok(validateSubject(''))
})

test('portal return paths stay inside the portal', () => {
  assert.equal(safePortalReturnPath('/portal/projects'), '/portal/projects')
  assert.equal(safePortalReturnPath('https://evil.example'), '/portal')
  assert.equal(safePortalReturnPath('//evil.example'), '/portal')
  assert.equal(safePortalReturnPath('/api/v1/client/auth/me'), '/portal')
  assert.equal(loginPath('/portal/documents'), '/portal/login?next=%2Fportal%2Fdocuments')
})

test('permission helpers only affect UX, not invented grants', () => {
  const viewer: ClientSessionView = {
    id: '1',
    email: 'v@example.com',
    name: 'Viewer',
    status: 'ACTIVE',
    organizations: [],
    activeOrganization: null,
    roles: ['CLIENT_VIEWER'],
    permissions: ['portal.projects.read', 'portal.documents.read', 'portal.messages.read'],
  }
  const member = { ...viewer, roles: ['CLIENT_MEMBER'], permissions: [...viewer.permissions, 'portal.messages.create'] }
  assert.equal(canCreateMessages(viewer), false)
  assert.equal(canCreateMessages(member), true)
  assert.equal(hasPermission(viewer, 'portal.documents.read'), true)
  assert.equal(hasPermission(viewer, 'portal.messages.create'), false)
})

test('API origin is not required and does not invent secrets', () => {
  assert.equal(getApiOrigin().includes('SECRET'), false)
  assert.equal(apiUrl('/api/v1/client/projects'), '/api/v1/client/projects')
})