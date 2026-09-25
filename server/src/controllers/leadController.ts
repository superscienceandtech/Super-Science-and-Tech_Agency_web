import type { Request, Response } from 'express'
import { crmScopeFromIds } from '../auth/crmScope.ts'
import type { Pool } from '../db/pool.ts'
import { createLead, getLead, listAllLeads, patchLead } from '../services/leadService.ts'
import { parseOrThrow, parseUuid } from '../validation/parse.ts'
import { createLeadSchema, patchLeadSchema } from '../validation/schemas.ts'

export function leadController(pool: Pool) {
  return {
    list: async (req: Request, res: Response) => {
      res.json({ data: await listAllLeads(pool, crmScopeFromIds(req.staffOrganizationIds)) })
    },
    get: async (req: Request, res: Response) => {
      const id = parseUuid(req.params.id, 'id')
      res.json({ data: await getLead(pool, id, crmScopeFromIds(req.staffOrganizationIds)) })
    },
    create: async (req: Request, res: Response) => {
      const input = parseOrThrow(createLeadSchema, req.body)
      res.status(201).json({ data: await createLead(pool, input, crmScopeFromIds(req.staffOrganizationIds)) })
    },
    patch: async (req: Request, res: Response) => {
      const id = parseUuid(req.params.id, 'id')
      const input = parseOrThrow(patchLeadSchema, req.body)
      res.json({ data: await patchLead(pool, id, input, crmScopeFromIds(req.staffOrganizationIds)) })
    },
  }
}
