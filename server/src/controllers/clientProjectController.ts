import type { Request, Response } from 'express'
import type { Pool } from '../db/pool.ts'
import { requireClientOrganizationScope } from '../portal/scope.ts'
import { getClientProject, listClientMilestones, listClientProjects } from '../portal/projectService.ts'
import { portalListQuerySchema } from '../portal/validation.ts'
import { parseOrThrow, parseUuid } from '../validation/parse.ts'

export function clientProjectController(pool: Pool) {
  return {
    list: async (req: Request, res: Response) => {
      const scope = requireClientOrganizationScope(req)
      const query = parseOrThrow(portalListQuerySchema, req.query)
      res.json(await listClientProjects(pool, scope.organizationId, query))
    },
    get: async (req: Request, res: Response) => {
      const scope = requireClientOrganizationScope(req)
      const id = parseUuid(req.params.id, 'id')
      res.json({ data: await getClientProject(pool, scope.organizationId, id) })
    },
    listMilestones: async (req: Request, res: Response) => {
      const scope = requireClientOrganizationScope(req)
      const projectId = parseUuid(req.params.id, 'id')
      res.json(await listClientMilestones(pool, scope.organizationId, projectId))
    },
  }
}
