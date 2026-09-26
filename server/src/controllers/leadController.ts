import type { Request, Response } from 'express'
import { crmScopeFromIds } from '../auth/crmScope.ts'
import type { Pool } from '../db/pool.ts'
import {
  assignLead,
  createLead,
  getLead,
  listLeadAssignees,
  listLeads,
  patchLead,
} from '../services/leadService.ts'
import { parseOrThrow, QUERY_INVALID, parseUuid } from '../validation/parse.ts'
import { assignLeadSchema, createLeadSchema, leadListQuerySchema, patchLeadSchema } from '../validation/schemas.ts'
import { staffActor } from './actor.ts'

export function leadController(pool: Pool) {
  return {
    list: async (req: Request, res: Response) => {
      const query = parseOrThrow(leadListQuerySchema, req.query, QUERY_INVALID)
      const actor = staffActor(req)
      const ownerId = query.owner === 'me' ? actor.staffUserId : query.owner
      res.json(
        await listLeads(
          pool,
          crmScopeFromIds(req.staffOrganizationIds),
          {
            q: query.q,
            status: query.status,
            ownerId,
            organizationId: query.organizationId,
            companyId: query.companyId,
            contactId: query.contactId,
            createdFrom: query.createdFrom,
            createdTo: query.createdTo,
          },
          { page: query.page, limit: query.limit },
        ),
      )
    },
    get: async (req: Request, res: Response) => {
      const id = parseUuid(req.params.id, 'id')
      res.json({ data: await getLead(pool, id, crmScopeFromIds(req.staffOrganizationIds)) })
    },
    create: async (req: Request, res: Response) => {
      const input = parseOrThrow(createLeadSchema, req.body)
      res
        .status(201)
        .json({ data: await createLead(pool, input, crmScopeFromIds(req.staffOrganizationIds), staffActor(req)) })
    },
    patch: async (req: Request, res: Response) => {
      const id = parseUuid(req.params.id, 'id')
      const input = parseOrThrow(patchLeadSchema, req.body)
      res.json({ data: await patchLead(pool, id, input, crmScopeFromIds(req.staffOrganizationIds), staffActor(req)) })
    },
    assignees: async (req: Request, res: Response) => {
      const id = parseUuid(req.params.id, 'id')
      res.json({
        data: await listLeadAssignees(pool, id, crmScopeFromIds(req.staffOrganizationIds), staffActor(req)),
      })
    },
    assign: async (req: Request, res: Response) => {
      const id = parseUuid(req.params.id, 'id')
      const input = parseOrThrow(assignLeadSchema, req.body)
      res.json({ data: await assignLead(pool, id, input, crmScopeFromIds(req.staffOrganizationIds), staffActor(req)) })
    },
  }
}
