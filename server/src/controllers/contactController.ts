import type { Request, Response } from 'express'
import { crmScopeFromIds } from '../auth/crmScope.ts'
import type { Pool } from '../db/pool.ts'
import { createContact, listAllContacts } from '../services/contactService.ts'
import { parseOrThrow } from '../validation/parse.ts'
import { createContactSchema } from '../validation/schemas.ts'

export function contactController(pool: Pool) {
  return {
    list: async (req: Request, res: Response) => {
      res.json({ data: await listAllContacts(pool, crmScopeFromIds(req.staffOrganizationIds)) })
    },
    create: async (req: Request, res: Response) => {
      const input = parseOrThrow(createContactSchema, req.body)
      res.status(201).json({ data: await createContact(pool, input, crmScopeFromIds(req.staffOrganizationIds)) })
    },
  }
}
