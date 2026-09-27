import type { Request, Response } from 'express'
import type { Pool } from '../db/pool.ts'
import {
  assignStaffOrganization,
  createOrganization,
  listAllOrganizations,
  removeStaffOrganization,
  setOrganizationTimezone,
} from '../services/organizationService.ts'
import { parseOrThrow, parseUuid } from '../validation/parse.ts'
import { assignOrganizationSchema, createOrganizationSchema, organizationTimezoneSchema } from '../validation/schemas.ts'
import { staffActor } from './actor.ts'

export function organizationController(pool: Pool) {
  return {
    list: async (_req: Request, res: Response) => {
      res.json({ data: await listAllOrganizations(pool) })
    },
    create: async (req: Request, res: Response) => {
      const input = parseOrThrow(createOrganizationSchema, req.body)
      const organization = await createOrganization(pool, input, {
        staffUserId: req.staff?.id,
        requestId: req.requestId,
      })
      res.status(201).json({ data: organization })
    },
    setTimezone: async (req: Request, res: Response) => {
      const organizationId = parseUuid(req.params.id, 'id')
      const input = parseOrThrow(organizationTimezoneSchema, req.body)
      res.json({ data: await setOrganizationTimezone(pool, { organizationId, timezone: input.timezone }, staffActor(req)) })
    },
    assignMember: async (req: Request, res: Response) => {
      const staffUserId = parseUuid(req.params.id, 'id')
      const input = parseOrThrow(assignOrganizationSchema, req.body)
      await assignStaffOrganization(
        pool,
        { staffUserId, organizationId: input.organizationId },
        { staffUserId: req.staff?.id, requestId: req.requestId },
      )
      res.status(204).end()
    },
    removeMember: async (req: Request, res: Response) => {
      const staffUserId = parseUuid(req.params.id, 'id')
      const organizationId = parseUuid(req.params.organizationId, 'organizationId')
      await removeStaffOrganization(
        pool,
        { staffUserId, organizationId },
        { staffUserId: req.staff?.id, requestId: req.requestId },
      )
      res.status(204).end()
    },
  }
}
