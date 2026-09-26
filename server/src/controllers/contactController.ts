import type { Request, Response } from 'express'
import { crmScopeFromIds } from '../auth/crmScope.ts'
import type { Pool } from '../db/pool.ts'
import { createContact, getContact, listContacts } from '../services/contactService.ts'
import { parseOrThrow, QUERY_INVALID, parseUuid } from '../validation/parse.ts'
import { contactListQuerySchema, createContactSchema } from '../validation/schemas.ts'
import { staffActor } from './actor.ts'

export function contactController(pool: Pool) {
  return {
    list: async (req: Request, res: Response) => {
      const query = parseOrThrow(contactListQuerySchema, req.query, QUERY_INVALID)
      res.json(
        await listContacts(
          pool,
          crmScopeFromIds(req.staffOrganizationIds),
          { q: query.q, organizationId: query.organizationId, companyId: query.companyId },
          { page: query.page, limit: query.limit },
        ),
      )
    },
    get: async (req: Request, res: Response) => {
      const id = parseUuid(req.params.id, 'id')
      res.json({ data: await getContact(pool, id, crmScopeFromIds(req.staffOrganizationIds)) })
    },
    create: async (req: Request, res: Response) => {
      const input = parseOrThrow(createContactSchema, req.body)
      res
        .status(201)
        .json({ data: await createContact(pool, input, crmScopeFromIds(req.staffOrganizationIds), staffActor(req)) })
    },
  }
}
