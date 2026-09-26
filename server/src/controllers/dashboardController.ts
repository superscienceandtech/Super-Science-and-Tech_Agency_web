import type { Request, Response } from 'express'
import { crmScopeFromIds } from '../auth/crmScope.ts'
import type { Pool } from '../db/pool.ts'
import { getDashboardSummary } from '../services/dashboardService.ts'
import { parseOrThrow, QUERY_INVALID } from '../validation/parse.ts'
import { dashboardQuerySchema } from '../validation/schemas.ts'
import { staffActor } from './actor.ts'

export function dashboardController(pool: Pool) {
  return {
    summary: async (req: Request, res: Response) => {
      const query = parseOrThrow(dashboardQuerySchema, req.query, QUERY_INVALID)
      res.json({
        data: await getDashboardSummary(pool, {
          scope: crmScopeFromIds(req.staffOrganizationIds),
          organizationId: query.organizationId,
          staffUserId: staffActor(req).staffUserId,
          permissions: req.staffGrants?.permissions ?? [],
        }),
      })
    },
  }
}
