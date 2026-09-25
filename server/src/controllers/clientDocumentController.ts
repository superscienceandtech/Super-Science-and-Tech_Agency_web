import type { Request, Response } from 'express'
import type { Pool } from '../db/pool.ts'
import { readClientUpload } from '../http/multipart.ts'
import { streamClientDocumentDownload } from '../portal/documentDownload.ts'
import { ingestAgencyDocument } from '../portal/documentIngest.ts'
import { getClientDocument, listClientDocuments } from '../portal/documentService.ts'
import { toDocumentPublic } from '../portal/dtos.ts'
import { requireClientOrganizationScope } from '../portal/scope.ts'
import { documentListQuerySchema, emptyQuerySchema } from '../portal/validation.ts'
import type { StorageProvider } from '../storage/types.ts'
import { validationError } from '../validation/errors.ts'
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
    upload: async (req: Request, res: Response) => {
      const scope = requireClientOrganizationScope(req)
      const upload = await readClientUpload(req, maxBytes)
      const projectId = upload.fields.projectId?.trim() || undefined
      if (projectId && !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(projectId)) {
        throw validationError('projectId is invalid.')
      }
      const document = await ingestAgencyDocument(pool, storage, {
        organizationId: scope.organizationId,
        projectId,
        name: upload.fields.name?.trim() || upload.filename,
        description: upload.fields.description,
        filename: upload.filename,
        body: upload.body,
        declaredMimeType: upload.mimeType,
        visibility: 'CLIENT',
        maxBytes,
        actor: {
          type: 'CLIENT',
          id: scope.clientUserId,
          action: 'CLIENT_DOCUMENT_UPLOADED',
          requestId: req.requestId,
        },
      })
      res.status(201).json({ data: toDocumentPublic(document) })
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
