import type { NextFunction, Request, Response } from 'express'
import { log } from '../logging/logger.ts'
import type { Pool } from '../db/pool.ts'
import { forbiddenError, unauthorizedError, validationError } from '../validation/errors.ts'
import {
  findRoleIdByKey,
  insertStaffUserRole,
  loadStaffGrants,
  staffUserHasRole,
  type StaffGrants,
} from './authorizationRepository.ts'
import type { Permission } from './permissions.ts'
import { isRoleKey, type RoleKey } from './roles.ts'

export async function resolveStaffGrants(pool: Pool, staffUserId: string): Promise<StaffGrants> {
  return loadStaffGrants(pool, staffUserId)
}

export async function assignStaffRole(
  pool: Pool,
  input: { staffUserId: string; roleKey: string },
  actor?: { staffUserId?: string; requestId?: string },
) {
  if (!isRoleKey(input.roleKey)) throw validationError('Unknown role.')
  const roleId = await findRoleIdByKey(pool, input.roleKey)
  if (!roleId) throw validationError('Unknown role.')
  if (await staffUserHasRole(pool, input.staffUserId, roleId)) {
    throw validationError('That role is already assigned.')
  }
  try {
    await insertStaffUserRole(pool, input.staffUserId, roleId)
  } catch (error) {
    const code = typeof error === 'object' && error && 'code' in error ? String(error.code) : ''
    if (code === '23503') throw validationError('The staff user does not exist.')
    if (code === '23505') throw validationError('That role is already assigned.')
    throw error
  }
  log('info', 'ROLE_ASSIGNED', {
    requestId: actor?.requestId,
    staffUserId: input.staffUserId,
    actorStaffUserId: actor?.staffUserId,
    roleKey: input.roleKey,
  })
}

export function staffHasPermission(grants: StaffGrants, permission: Permission) {
  return grants.permissions.includes(permission)
}

export function requirePermission(pool: Pool, permission: Permission) {
  return requireAnyPermission(pool, [permission])
}

/** Passes when the caller holds at least one of the permissions. */
export function requireAnyPermission(pool: Pool, permissions: readonly Permission[]) {
  return async (req: Request, _res: Response, next: NextFunction) => {
    try {
      if (!req.staff) {
        next(unauthorizedError())
        return
      }
      const grants = req.staffGrants ?? (await loadStaffGrants(pool, req.staff.id))
      req.staffGrants = grants
      if (!permissions.some((permission) => staffHasPermission(grants, permission))) {
        log('info', 'AUTHORIZATION_DENIED', {
          requestId: req.requestId,
          staffUserId: req.staff.id,
          permission: permissions.join('|'),
        })
        next(forbiddenError())
        return
      }
      next()
    } catch (error) {
      next(error instanceof Error ? error : forbiddenError())
    }
  }
}

export type { RoleKey }
