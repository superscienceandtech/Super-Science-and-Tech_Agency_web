import assert from 'node:assert/strict'
import { test } from 'node:test'
import { staffLoginPath, safeStaffReturnPath } from './auth/paths.ts'
import { messageForStatus } from './lib/errors.ts'
import { actorLabel } from './lib/labels.ts'
import { isUuid, listKey, listQuery, normalizeSearch, pageCount, STAFF_SEARCH_MAX } from './lib/paging.ts'
import { activityCreatePayload, assignmentPayload, LEAD_STATUSES, leadStatusPayload } from './lib/payloads.ts'
import { canAssignLeads, canManageStaff, canReadLeads, canUpdateLeads } from './lib/permissions.ts'
import { scopeLabel, scopeSelection } from './lib/scope.ts'
import type { StaffSessionView } from './types.ts'

const session = (permissions: StaffSessionView['permissions']): StaffSessionView => ({
  id: 's1',
  email: 'staff@example.com',
  displayName: 'Staff',
  status: 'ACTIVE',
  roles: ['VIEWER'],
  permissions,
  organizations: [],
})

test('unauthenticated staff traffic stays on the staff login route', () => {
  assert.equal(staffLoginPath('/staff'), '/staff/login')
  assert.equal(staffLoginPath('/staff/leads'), '/staff/login?next=%2Fstaff%2Fleads')
  assert.equal(staffLoginPath('/portal'), '/staff/login')
  assert.equal(safeStaffReturnPath('https://example.test'), '/staff')
})

test('viewer can read leads and cannot update them or manage staff', () => {
  const viewer = session(['crm.leads.read', 'crm.companies.read', 'crm.contacts.read', 'crm.activities.read'])
  assert.equal(canReadLeads(viewer), true)
  assert.equal(canUpdateLeads(viewer), false)
  assert.equal(canManageStaff(viewer), false)
})

test('lead and activity payloads do not choose identity or organization', () => {
  const status = leadStatusPayload('QUALIFIED')
  const activity = activityCreatePayload({ type: 'NOTE', description: 'Called the contact.' })
  assert.deepEqual(status, { status: 'QUALIFIED' })
  assert.equal('organizationId' in status, false)
  assert.equal('createdBy' in activity, false)
  assert.equal('ownerId' in activity, false)
})

test('only roles granted crm.leads.assign see assignment controls', () => {
  assert.equal(canAssignLeads(session(['crm.leads.read', 'crm.leads.assign'])), true)
  assert.equal(canAssignLeads(session(['crm.leads.read', 'crm.leads.update'])), false)
  assert.equal(canAssignLeads(null), false)
})

test('assignment payload sends null for unassigned and never an organization', () => {
  assert.deepEqual(assignmentPayload(''), { ownerId: null })
  assert.deepEqual(assignmentPayload('0def7706-5831-4418-a9d5-540dd171ac1a'), {
    ownerId: '0def7706-5831-4418-a9d5-540dd171ac1a',
  })
})

test('list queries drop empty filters, normalize search and omit page 1', () => {
  assert.deepEqual(listQuery({ q: '  Alpha \t  Robotics ', status: '', owner: undefined, page: 1, limit: 20 }), {
    q: 'Alpha Robotics',
    limit: 20,
  })
  assert.deepEqual(listQuery({ q: '   ', organizationId: 'unassigned', page: 3 }), { organizationId: 'unassigned', page: 3 })
  assert.equal(normalizeSearch('x'.repeat(250)).length, STAFF_SEARCH_MAX)
  assert.equal(normalizeSearch("' OR 1=1 --"), "' OR 1=1 --")
})

test('list keys are stable regardless of filter order', () => {
  assert.equal(listKey('leads', { status: 'NEW', q: 'a' }), listKey('leads', { q: 'a', status: 'NEW' }))
  assert.notEqual(listKey('leads', { q: 'a' }), listKey('leads', { q: 'b' }))
})

test('page count comes from server totals and never invents pages', () => {
  assert.equal(pageCount({ page: 1, limit: 20, total: 0 }), 1)
  assert.equal(pageCount({ page: 1, limit: 20, total: 20 }), 1)
  assert.equal(pageCount({ page: 1, limit: 20, total: 21 }), 2)
  assert.equal(pageCount(undefined), 1)
})

test('organization context only keeps memberships the session reports', () => {
  const organizations = [{ id: 'a1', name: 'Alpha' }]
  assert.equal(scopeSelection('', organizations), '')
  assert.equal(scopeSelection('unassigned', organizations), 'unassigned')
  assert.equal(scopeSelection('a1', organizations), 'a1')
  assert.equal(scopeSelection('someone-elses-org', organizations), '')
  assert.equal(scopeLabel('a1', organizations), 'Alpha')
  assert.equal(scopeLabel('unassigned', organizations), 'Unassigned intake')
})

test('route ids are validated before they reach API filters', () => {
  assert.equal(isUuid('0def7706-5831-4418-a9d5-540dd171ac1a'), true)
  assert.equal(isUuid("1' OR '1'='1"), false)
  assert.equal(isUuid(''), false)
})

test('lead statuses stay the fixed seven and activity actors are labelled safely', () => {
  assert.deepEqual([...LEAD_STATUSES], ['NEW', 'CONTACTED', 'QUALIFIED', 'DISCOVERY', 'PROPOSAL', 'WON', 'LOST'])
  assert.equal(actorLabel({ actorName: 'Sales Alpha', actorKind: 'staff' }), 'Sales Alpha')
  assert.equal(actorLabel({ actorName: null, actorKind: 'system' }), 'System')
  assert.equal(actorLabel({ actorName: null, actorKind: 'unknown' }), 'Unknown staff member')
})

test('staff errors stay generic for server failures', () => {
  assert.equal(messageForStatus(401), 'Your session has expired. Sign in again.')
  assert.equal(messageForStatus(403), 'You do not have permission to do that.')
  assert.equal(messageForStatus(404), 'That item is not available.')
  assert.equal(messageForStatus(500, 'DB', 'select * from staff_users'), 'The service is temporarily unavailable. Try again shortly.')
})
