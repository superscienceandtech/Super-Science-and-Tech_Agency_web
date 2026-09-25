import { createHash, randomUUID } from 'node:crypto'
import { recordAudit } from '../audit/audit.ts'
import { log } from '../logging/logger.ts'
import type { Pool } from '../db/pool.ts'
import type { StorageProvider } from '../storage/types.ts'
import { StorageError } from '../storage/types.ts'
import { validateStoredFile } from '../storage/content.ts'
import { createStorageKey } from '../storage/keys.ts'
import { notFoundError, storageUnavailableError, validationError } from '../validation/errors.ts'
import {
  getDocumentById,
  insertDocument,
  listDocumentStorageKeys,
  updateDocumentStatus,
} from './documentRepository.ts'
import { getProjectInOrganization } from './projectRepository.ts'
import { getOrganizationById } from '../repositories/organizationRepository.ts'
import type { DocumentStatus, DocumentVisibility } from './types.ts'

export async function ingestAgencyDocument(
  pool: Pool,
  storage: StorageProvider,
  input: {
    organizationId: string
    projectId?: string
    name: string
    description?: string
    filename: string
    body: Buffer
    declaredMimeType?: string
    visibility?: DocumentVisibility
    maxBytes: number
    actor?: { type: 'CLIENT' | 'STAFF' | 'SYSTEM'; id?: string; action: string; requestId?: string }
  },
) {
  const organization = await getOrganizationById(pool, input.organizationId)
  if (!organization) throw validationError('organizationId does not match an existing organization.')
  if (input.projectId) {
    const project = await getProjectInOrganization(pool, input.projectId, organization.id)
    if (!project) throw validationError('projectId does not belong to the organization.')
  }

  const validated = validateStoredFile({
    filename: input.filename,
    body: input.body,
    declaredMimeType: input.declaredMimeType,
    maxBytes: input.maxBytes,
  })
  const documentId = randomUUID()
  const storageKey = createStorageKey(organization.id, documentId)
  const contentSha256 = createHash('sha256').update(input.body).digest('hex')

  try {
    await storage.putObject({
      key: storageKey,
      body: input.body,
      contentType: validated.mimeType,
    })
    const meta = await storage.headObject(storageKey)
    if (!meta || meta.contentLength !== validated.sizeBytes) {
      await storage.deleteObject(storageKey).catch(() => undefined)
      log('error', 'DOCUMENT_UPLOAD_FAILED', { organizationId: organization.id, reason: 'verify' })
      throw storageUnavailableError()
    }
  } catch (error) {
    if (error instanceof StorageError) {
      log('error', 'DOCUMENT_UPLOAD_FAILED', { organizationId: organization.id, reason: error.code })
      throw storageUnavailableError()
    }
    throw error
  }

  try {
    const document = await insertDocument(pool, {
      id: documentId,
      organizationId: organization.id,
      projectId: input.projectId,
      name: input.name.trim() || validated.filename,
      description: input.description?.trim() ?? '',
      mimeType: validated.mimeType,
      sizeBytes: validated.sizeBytes,
      storageKey,
      contentSha256,
      visibility: input.visibility ?? 'INTERNAL',
      status: 'AVAILABLE',
    })
    log('info', 'DOCUMENT_UPLOAD_COMPLETED', {
      documentId: document.id,
      organizationId: organization.id,
      sizeBytes: validated.sizeBytes,
    })
    if (input.actor) {
      await recordAudit(pool, {
        actorType: input.actor.type,
        actorId: input.actor.id,
        organizationId: organization.id,
        action: input.actor.action,
        resourceType: 'client_document',
        resourceId: document.id,
        outcome: 'SUCCESS',
        requestId: input.actor.requestId,
        metadata: { sizeBytes: validated.sizeBytes },
      })
    }
    return document
  } catch (error) {
    await storage.deleteObject(storageKey).catch(() => undefined)
    log('error', 'DOCUMENT_UPLOAD_FAILED', { organizationId: organization.id, reason: 'persist' })
    throw error
  }
}

export async function withdrawDocument(pool: Pool, id: string) {
  const existing = await getDocumentById(pool, id)
  if (!existing) throw notFoundError('Document not found.')
  const document = await updateDocumentStatus(pool, id, 'WITHDRAWN' satisfies DocumentStatus)
  if (!document) throw notFoundError('Document not found.')
  log('info', 'DOCUMENT_WITHDRAWN', { documentId: document.id, organizationId: document.organizationId })
  return document
}

export async function cleanupOrphanedStorageObjects(pool: Pool, storage: StorageProvider) {
  const recorded = new Set(await listDocumentStorageKeys(pool))
  const stored = await storage.listKeys()
  let removed = 0
  for (const key of stored) {
    if (recorded.has(key)) continue
    await storage.deleteObject(key)
    removed += 1
  }
  return { scanned: stored.length, removed }
}
