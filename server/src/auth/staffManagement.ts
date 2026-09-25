import { log } from '../logging/logger.ts'
import type { Pool } from '../db/pool.ts'
import { conflictError, notFoundError, validationError } from '../validation/errors.ts'
import {
  countActiveAdmins,
  deleteStaffUserRole,
  findRoleIdByKey,
  loadRolesForStaffUsers,
  loadStaffGrants,
  staffUserHasRole,
} from './authorizationRepository.ts'
import { assignStaffRole } from './authorization.ts'
import type { StaffDirectoryEntry, StaffStatus, StaffUser } from './domain.ts'
import { isRoleKey, type RoleKey } from './roles.ts'
import { revokeSessionsForStaffUser } from './sessionRepository.ts'
import { countStaffUsers, findStaffUserById, listStaffUsers, setStaffUserStatus } from './staffUserRepository.ts'

export function toStaffDirectoryEntry(user: StaffUser, roles: RoleKey[]): StaffDirectoryEntry {
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    status: user.status,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
    lastLoginAt: user.lastLoginAt,
    roles,
  }
}

export async function listStaffDirectory(pool: Pool, input: { page: number; limit: number }) {
  const total = await countStaffUsers(pool)
  const offset = (input.page - 1) * input.limit
  const users = await listStaffUsers(pool, { offset, limit: input.limit })
  const roles = await loadRolesForStaffUsers(
    pool,
    users.map((user) => user.id),
  )
  return {
    data: users.map((user) => toStaffDirectoryEntry(user, roles.get(user.id) ?? [])),
    meta: { page: input.page, limit: input.limit, total },
  }
}

export async function getStaffDirectoryUser(pool: Pool, id: string, requestId?: string) {
  const user = await findStaffUserById(pool, id)
  if (!user) throw notFoundError('Staff user not found.')
  const grants = await loadStaffGrants(pool, user.id)
  log('info', 'STAFF_VIEWED', { requestId, staffUserId: user.id })
  return {
    ...toStaffDirectoryEntry(user, grants.roles),
    permissions: grants.permissions,
  }
}

export async function changeStaffStatus(
  pool: Pool,
  input: { staffUserId: string; status: StaffStatus; actorStaffUserId: string; requestId?: string },
) {
  const user = await findStaffUserById(pool, input.staffUserId)
  if (!user) throw notFoundError('Staff user not found.')
  if (user.status === input.status) return user

  if (input.status === 'DISABLED') {
    if (user.id === input.actorStaffUserId) {
      throw conflictError('You cannot disable your own account.')
    }
    await assertNotLastActiveAdmin(pool, user)
    await setStaffUserStatus(pool, user.id, 'DISABLED')
    await revokeSessionsForStaffUser(pool, user.id, new Date())
    log('info', 'STAFF_DISABLED', {
      requestId: input.requestId,
      staffUserId: user.id,
      actorStaffUserId: input.actorStaffUserId,
    })
  } else {
    await setStaffUserStatus(pool, user.id, 'ACTIVE')
    log('info', 'STAFF_ENABLED', {
      requestId: input.requestId,
      staffUserId: user.id,
      actorStaffUserId: input.actorStaffUserId,
    })
  }

  const updated = await findStaffUserById(pool, user.id)
  if (!updated) throw notFoundError('Staff user not found.')
  return updated
}

export async function removeStaffRole(
  pool: Pool,
  input: { staffUserId: string; roleKey: string },
  actor?: { staffUserId?: string; requestId?: string },
) {
  if (!isRoleKey(input.roleKey)) throw validationError('Unknown role.')
  const user = await findStaffUserById(pool, input.staffUserId)
  if (!user) throw notFoundError('Staff user not found.')
  const roleId = await findRoleIdByKey(pool, input.roleKey)
  if (!roleId) throw validationError('Unknown role.')
  if (!(await staffUserHasRole(pool, user.id, roleId))) {
    throw validationError('That role is not assigned.')
  }
  if (input.roleKey === 'ADMIN') await assertNotLastActiveAdmin(pool, user)
  await deleteStaffUserRole(pool, user.id, roleId)
  log('info', 'STAFF_ROLE_REMOVED', {
    requestId: actor?.requestId,
    staffUserId: user.id,
    actorStaffUserId: actor?.staffUserId,
    roleKey: input.roleKey,
  })
}

export async function assignManagedStaffRole(
  pool: Pool,
  input: { staffUserId: string; roleKey: string },
  actor?: { staffUserId?: string; requestId?: string },
) {
  const user = await findStaffUserById(pool, input.staffUserId)
  if (!user) throw notFoundError('Staff user not found.')
  await assignStaffRole(pool, input, actor)
}

async function assertNotLastActiveAdmin(pool: Pool, user: StaffUser) {
  if (user.status !== 'ACTIVE') return
  const grants = await loadStaffGrants(pool, user.id)
  if (!grants.roles.includes('ADMIN')) return
  const activeAdmins = await countActiveAdmins(pool)
  if (activeAdmins <= 1) {
    throw conflictError('The system must retain at least one active administrator.')
  }
}
