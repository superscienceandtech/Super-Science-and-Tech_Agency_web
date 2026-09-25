import assert from 'node:assert/strict'
import { test } from 'node:test'
import { staffLoginPath, safeStaffReturnPath } from './auth/paths.ts'
import { messageForStatus } from './lib/errors.ts'
import { activityCreatePayload, leadStatusPayload } from './lib/payloads.ts'
import { canManageStaff, canReadLeads, canUpdateLeads } from './lib/permissions.ts'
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

test('staff errors stay generic for server failures', () => {
  assert.equal(messageForStatus(401), 'Your session has expired. Sign in again.')
  assert.equal(messageForStatus(403), 'You do not have permission to do that.')
  assert.equal(messageForStatus(404), 'That item is not available.')
  assert.equal(messageForStatus(500, 'DB', 'select * from staff_users'), 'The service is temporarily unavailable. Try again shortly.')
})
