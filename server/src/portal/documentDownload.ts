import type { Response } from 'express'
import { pipeline } from 'node:stream/promises'
import { recordAudit } from '../audit/audit.ts'
import { log } from '../logging/logger.ts'
import type { Pool } from '../db/pool.ts'
import { contentDispositionAttachment } from '../storage/filenames.ts'
import { isAllowedDownloadMimeType } from '../storage/content.ts'
import type { StorageProvider } from '../storage/types.ts'
import { StorageError } from '../storage/types.ts'
import { notFoundError, storageUnavailableError } from '../validation/errors.ts'
import { getClientVisibleDocument } from './documentRepository.ts'

export async function streamClientDocumentDownload(
  pool: Pool,
  storage: StorageProvider,
  input: {
    organizationId: string
    clientUserId: string
    documentId: string
    requestId?: string
    maxBytes: number
    res: Response
  },
) {
  const document = await getClientVisibleDocument(pool, input.documentId, input.organizationId)
  if (!document) {
    log('info', 'DOCUMENT_DOWNLOAD_DENIED', {
      requestId: input.requestId,
      clientUserId: input.clientUserId,
      organizationId: input.organizationId,
    })
    throw notFoundError('Document not found.')
  }
  if (!document.storageKey) {
    log('error', 'DOCUMENT_DOWNLOAD_FAILED', {
      requestId: input.requestId,
      documentId: document.id,
      organizationId: input.organizationId,
      reason: 'missing-key',
    })
    throw storageUnavailableError()
  }

  try {
    const object = await storage.getObject(document.storageKey)
    if (!object || object.contentLength > input.maxBytes) {
      log('error', 'DOCUMENT_DOWNLOAD_FAILED', {
        requestId: input.requestId,
        documentId: document.id,
        organizationId: input.organizationId,
        reason: object ? 'size' : 'missing',
      })
      throw storageUnavailableError()
    }

    const mimeType = isAllowedDownloadMimeType(document.mimeType) ? document.mimeType : 'application/octet-stream'
    input.res.status(200)
    input.res.setHeader('Content-Type', mimeType)
    input.res.setHeader('Content-Length', String(object.contentLength))
    input.res.setHeader('Content-Disposition', contentDispositionAttachment(document.name))
    input.res.setHeader('X-Content-Type-Options', 'nosniff')
    input.res.setHeader('Cache-Control', 'no-store')
    log('info', 'DOCUMENT_DOWNLOAD_AUTHORIZED', {
      requestId: input.requestId,
      documentId: document.id,
      organizationId: input.organizationId,
      clientUserId: input.clientUserId,
    })
    await recordAudit(pool, {
      actorType: 'CLIENT',
      actorId: input.clientUserId,
      organizationId: input.organizationId,
      action: 'CLIENT_DOCUMENT_DOWNLOADED',
      resourceType: 'client_document',
      resourceId: document.id,
      outcome: 'SUCCESS',
      requestId: input.requestId,
    })
    await pipeline(object.body, input.res)
  } catch (error) {
    if (error instanceof StorageError) {
      log('error', 'DOCUMENT_DOWNLOAD_FAILED', {
        requestId: input.requestId,
        documentId: document.id,
        organizationId: input.organizationId,
        reason: error.code,
      })
      throw storageUnavailableError()
    }
    throw error
  }
}
