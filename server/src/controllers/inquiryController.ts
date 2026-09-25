import type { Request, Response } from 'express'
import type { Pool } from '../db/pool.ts'
import { submitProjectInquiry } from '../services/inquiryService.ts'
import { parseOrThrow } from '../validation/parse.ts'
import { projectInquirySchema } from '../validation/schemas.ts'

export function inquiryController(pool: Pool) {
  return {
    create: async (req: Request, res: Response) => {
      const input = parseOrThrow(projectInquirySchema, req.body)
      const result = await submitProjectInquiry(pool, input)
      res.status(201).json({
        data: {
          inquiryId: result.inquiry.id,
          leadId: result.lead.id,
          attachmentAccepted: false,
        },
      })
    },
  }
}
