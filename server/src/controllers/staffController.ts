import type { Request, Response } from 'express'
import type { Pool } from '../db/pool.ts'
import {
  assignManagedStaffRole,
  changeStaffStatus,
  getStaffDirectoryUser,
  listStaffDirectory,
  removeStaffRole,
  toStaffDirectoryEntry,
} from '../auth/staffManagement.ts'
import { loadStaffGrants } from '../auth/authorizationRepository.ts'
import { assignRoleSchema, staffListQuerySchema, staffStatusSchema } from '../auth/validation.ts'
import { parseOrThrow, parseUuid } from '../validation/parse.ts'
import { isRoleKey } from '../auth/roles.ts'
import { validationError } from '../validation/errors.ts'
import { listStaffMemberships } from '../repositories/organizationRepository.ts'
import { staffActor } from './actor.ts'

function canManageStaff(req: Request) {
  return req.staffGrants?.permissions.includes('staff.users.manage') ?? false
}

export function staffController(pool: Pool) {
  return {
    list: async (req: Request, res: Response) => {
      const query = parseOrThrow(staffListQuerySchema, req.query)
      res.json(await listStaffDirectory(pool, query, { includeOrganizations: canManageStaff(req) }))
    },
    get: async (req: Request, res: Response) => {
      const id = parseUuid(req.params.id, 'id')
      res.json({
        data: await getStaffDirectoryUser(pool, id, req.requestId, { includeOrganizations: canManageStaff(req) }),
      })
    },
    myOrganizations: async (req: Request, res: Response) => {
      res.json({ data: await listStaffMemberships(pool, staffActor(req).staffUserId) })
    },
    patchStatus: async (req: Request, res: Response) => {
      const id = parseUuid(req.params.id, 'id')
      const input = parseOrThrow(staffStatusSchema, req.body)
      if (!req.staff) throw validationError('Authentication is required.')
      const user = await changeStaffStatus(pool, {
        staffUserId: id,
        status: input.status,
        actorStaffUserId: req.staff.id,
        requestId: req.requestId,
      })
      const grants = await loadStaffGrants(pool, user.id)
      res.json({ data: toStaffDirectoryEntry(user, grants.roles) })
    },
    assignRole: async (req: Request, res: Response) => {
      const input = parseOrThrow(assignRoleSchema, req.body)
      await assignManagedStaffRole(pool, input, {
        staffUserId: req.staff?.id,
        requestId: req.requestId,
      })
      res.status(204).end()
    },
    removeRole: async (req: Request, res: Response) => {
      const id = parseUuid(req.params.id, 'id')
      const roleKey = Array.isArray(req.params.roleKey) ? req.params.roleKey[0] : req.params.roleKey
      if (!roleKey || !isRoleKey(roleKey)) throw validationError('Unknown role.')
      await removeStaffRole(
        pool,
        { staffUserId: id, roleKey },
        { staffUserId: req.staff?.id, requestId: req.requestId },
      )
      res.status(204).end()
    },
  }
}
