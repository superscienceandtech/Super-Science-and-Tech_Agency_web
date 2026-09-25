import type { Request, Response } from 'express'
import type { Pool } from '../db/pool.ts'
import { assignStaffRole } from '../auth/authorization.ts'
import { assignRoleSchema } from '../auth/validation.ts'
import { parseOrThrow } from '../validation/parse.ts'

export function staffAuthorizationController(pool: Pool) {
  return {
    assignRole: async (req: Request, res: Response) => {
      const input = parseOrThrow(assignRoleSchema, req.body)
      await assignStaffRole(pool, input, {
        staffUserId: req.staff?.id,
        requestId: req.requestId,
      })
      res.status(204).end()
    },
  }
}
