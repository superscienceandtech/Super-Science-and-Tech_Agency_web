import type { Request, Response } from 'express'
import { crmScopeFromIds } from '../auth/crmScope.ts'
import type { Pool } from '../db/pool.ts'
import { createCompany, getCompany, listCompanies } from '../services/companyService.ts'
import { parseOrThrow, QUERY_INVALID, parseUuid } from '../validation/parse.ts'
import { companyListQuerySchema, createCompanySchema } from '../validation/schemas.ts'
import { staffActor } from './actor.ts'

export function companyController(pool: Pool) {
  return {
    list: async (req: Request, res: Response) => {
      const query = parseOrThrow(companyListQuerySchema, req.query, QUERY_INVALID)
      res.json(
        await listCompanies(
          pool,
          crmScopeFromIds(req.staffOrganizationIds),
          {
            q: query.q,
            organizationId: query.organizationId,
            createdFrom: query.createdFrom,
            createdTo: query.createdTo,
          },
          { page: query.page, limit: query.limit },
        ),
      )
    },
    get: async (req: Request, res: Response) => {
      const id = parseUuid(req.params.id, 'id')
      res.json({ data: await getCompany(pool, id, crmScopeFromIds(req.staffOrganizationIds)) })
    },
    create: async (req: Request, res: Response) => {
      const input = parseOrThrow(createCompanySchema, req.body)
      res
        .status(201)
        .json({ data: await createCompany(pool, input, crmScopeFromIds(req.staffOrganizationIds), staffActor(req)) })
    },
  }
}
