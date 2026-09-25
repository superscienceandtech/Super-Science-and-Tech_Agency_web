import type { Request, Response } from 'express'
import type { Pool } from '../db/pool.ts'
import { streamClientDocumentDownload } from '../portal/documentDownload.ts'
import { getClientDocument, listClientDocuments } from '../portal/documentService.ts'
import { requireClientOrganizationScope } from '../portal/scope.ts'
import { documentListQuerySchema, emptyQuerySchema } from '../portal/validation.ts'
import type { StorageProvider } from '../storage/types.ts'
import { parseOrThrow, parseUuid } from '../validation/parse.ts'

export function clientDocumentController(pool: Pool, storage: StorageProvider, maxBytes: number) {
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
    download: async (req: Request, res: Response) => {
      const scope = requireClientOrganizationScope(req)
      parseOrThrow(emptyQuerySchema, req.query)
      const id = parseUuid(req.params.id, 'id')
      await streamClientDocumentDownload(pool, storage, {
        organizationId: scope.organizationId,
        clientUserId: scope.clientUserId,
        documentId: id,
        requestId: req.requestId,
        maxBytes,
        res,
      })
    },
  }
}
