import type { Request, Response } from 'express'
import { crmScopeFromIds } from '../auth/crmScope.ts'
import type { Pool } from '../db/pool.ts'
import { addLeadActivity, listLeadActivities } from '../services/activityService.ts'
import { parseOrThrow, parseUuid } from '../validation/parse.ts'
import { createActivitySchema } from '../validation/schemas.ts'

export function activityController(pool: Pool) {
  return {
    list: async (req: Request, res: Response) => {
      const leadId = parseUuid(req.params.id, 'id')
      res.json({ data: await listLeadActivities(pool, leadId, crmScopeFromIds(req.staffOrganizationIds)) })
    },
    create: async (req: Request, res: Response) => {
      const leadId = parseUuid(req.params.id, 'id')
      const input = parseOrThrow(createActivitySchema, req.body)
      res
        .status(201)
        .json({ data: await addLeadActivity(pool, leadId, input, crmScopeFromIds(req.staffOrganizationIds)) })
    },
  }
}
