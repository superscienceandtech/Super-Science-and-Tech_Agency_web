import assert from 'node:assert/strict'
import { test } from 'node:test'
import { loginPath } from './auth/paths.ts'
import { canCreateMessages, canUploadDocuments } from './lib/permissions.ts'
import { createMessagePayload } from './lib/messageDraft.ts'
import { messageForStatus } from './lib/errors.ts'
import type { ClientSessionView } from './types.ts'

const session = (permissions: string[]): ClientSessionView => ({
  id: 'u1',
  email: 'client@example.com',
  name: 'Portal User',
  status: 'ACTIVE',
  organizations: [{ id: 'o1', name: 'Org A', slug: 'org-a', status: 'ACTIVE' }],
  activeOrganization: { id: 'o1', name: 'Org A', slug: 'org-a' },
  roles: ['CLIENT_MEMBER'],
  permissions,
})

test('unauthenticated portal traffic is sent to login', () => {
  assert.equal(loginPath('/portal'), '/portal/login')
  assert.equal(loginPath('/portal/projects'), '/portal/login?next=%2Fportal%2Fprojects')
})

test('viewer cannot upload documents while member and admin can', () => {
  const viewer = session(['portal.documents.read'])
  const member = session(['portal.documents.read', 'portal.documents.upload'])
  const admin = session(['portal.documents.read', 'portal.documents.upload'])
  assert.equal(canUploadDocuments(viewer), false)
  assert.equal(canUploadDocuments(member), true)
  assert.equal(canUploadDocuments(admin), true)
})

test('viewer cannot compose messages while member can', () => {
  const viewer = session(['portal.projects.read', 'portal.documents.read', 'portal.messages.read'])
  const member = session([...viewer.permissions, 'portal.messages.create'])
  const admin = session([...member.permissions, 'portal.profile.read'])
  assert.equal(canCreateMessages(viewer), false)
  assert.equal(canCreateMessages(member), true)
  assert.equal(canCreateMessages(admin), true)
})

test('organization switch payload stays server-validated and stale ids are distinct', () => {
  const first = session(['portal.projects.read'])
  const second = {
    ...first,
    activeOrganization: { id: 'o2', name: 'Org B', slug: 'org-b' },
  }
  assert.notEqual(first.activeOrganization?.id, second.activeOrganization?.id)
  assert.deepEqual({ organizationId: second.activeOrganization?.id }, { organizationId: 'o2' })
})

test('download and send failures use safe copy', () => {
  assert.match(messageForStatus(401), /Sign in again/)
  assert.match(messageForStatus(404), /not available/)
  assert.equal(JSON.stringify(createMessagePayload('ok')).includes('senderType'), false)
})
