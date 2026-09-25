import type { Request, Response } from 'express'
import type { Pool } from '../db/pool.ts'
import { createCompany, listAllCompanies } from '../services/companyService.ts'
import { parseOrThrow } from '../validation/parse.ts'
import { createCompanySchema } from '../validation/schemas.ts'

export function companyController(pool: Pool) {
  return {
    list: async (_req: Request, res: Response) => {
      res.json({ data: await listAllCompanies(pool) })
    },
    create: async (req: Request, res: Response) => {
      const input = parseOrThrow(createCompanySchema, req.body)
      res.status(201).json({ data: await createCompany(pool, input) })
    },
  }
}
