import type { Request, Response } from 'express'
import type { Pool } from '../db/pool.ts'
import { getClientDocument, listClientDocuments } from '../portal/documentService.ts'
import { requireClientOrganizationScope } from '../portal/scope.ts'
import { documentListQuerySchema } from '../portal/validation.ts'
import { parseOrThrow, parseUuid } from '../validation/parse.ts'

export function clientDocumentController(pool: Pool) {
  return {
    list: async (req: Request, res: Response) => {
      const scope = requireClientOrganizationScope(req)
      const query = parseOrThrow(documentListQuerySchema, req.query)
      res.json(await listClientDocuments(pool, scope.organizationId, query))
    },
    get: async (req: Request, res: Response) => {
      const scope = requireClientOrganizationScope(req)
      const id = parseUuid(req.params.id, 'id')
      res.json({ data: await getClientDocument(pool, scope.organizationId, id) })
    },
  }
}
