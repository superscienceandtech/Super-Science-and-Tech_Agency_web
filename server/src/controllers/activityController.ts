import type { Request, Response } from 'express'
import { crmScopeFromIds } from '../auth/crmScope.ts'
import type { Pool } from '../db/pool.ts'
import { addLeadActivity, listActivities, listLeadActivities } from '../services/activityService.ts'
import { parseOrThrow, QUERY_INVALID, parseUuid } from '../validation/parse.ts'
import { activityListQuerySchema, createActivitySchema } from '../validation/schemas.ts'
import { staffActor } from './actor.ts'

export function activityController(pool: Pool) {
  return {
    feed: async (req: Request, res: Response) => {
      const query = parseOrThrow(activityListQuerySchema, req.query, QUERY_INVALID)
      res.json(
        await listActivities(
          pool,
          crmScopeFromIds(req.staffOrganizationIds),
          {
            leadId: query.leadId,
            type: query.type,
            organizationId: query.organizationId,
            from: query.from,
            to: query.to,
          },
          { page: query.page, limit: query.limit },
        ),
      )
    },
    list: async (req: Request, res: Response) => {
      const leadId = parseUuid(req.params.id, 'id')
      res.json({ data: await listLeadActivities(pool, leadId, crmScopeFromIds(req.staffOrganizationIds)) })
    },
    create: async (req: Request, res: Response) => {
      const leadId = parseUuid(req.params.id, 'id')
      const input = parseOrThrow(createActivitySchema, req.body)
      res.status(201).json({
        data: await addLeadActivity(pool, leadId, input, crmScopeFromIds(req.staffOrganizationIds), staffActor(req)),
      })
    },
  }
}
