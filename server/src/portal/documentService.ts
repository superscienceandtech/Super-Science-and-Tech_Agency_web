import type { Pool } from '../db/pool.ts'
import { getOrganizationById } from '../repositories/organizationRepository.ts'
import { notFoundError, validationError } from '../validation/errors.ts'
import { toDocumentPublic } from './dtos.ts'
import {
  countClientVisibleDocuments,
  getClientVisibleDocument,
  insertDocument,
  listClientVisibleDocuments,
} from './documentRepository.ts'
import { getProjectInOrganization } from './projectRepository.ts'
import type { DocumentStatus, DocumentVisibility } from './types.ts'

export async function createDocument(
  pool: Pool,
  input: {
    organizationId: string
    projectId?: string
    name: string
    description?: string
    mimeType?: string
    sizeBytes?: number
    storageKey?: string
    contentSha256?: string
    visibility?: DocumentVisibility
    status?: DocumentStatus
  },
) {
  const organization = await getOrganizationById(pool, input.organizationId)
  if (!organization) throw validationError('organizationId does not match an existing organization.')
  if (input.projectId) {
    const project = await getProjectInOrganization(pool, input.projectId, organization.id)
    if (!project) throw validationError('projectId does not belong to the organization.')
  }
  return insertDocument(pool, {
    organizationId: organization.id,
    projectId: input.projectId,
    name: input.name.trim(),
    description: input.description?.trim() ?? '',
    mimeType: input.mimeType,
    sizeBytes: input.sizeBytes,
    storageKey: input.storageKey,
    contentSha256: input.contentSha256,
    visibility: input.visibility ?? 'INTERNAL',
    status: input.status ?? 'AVAILABLE',
  })
}

export async function listClientDocuments(
  pool: Pool,
  organizationId: string,
  input: { page: number; limit: number; projectId?: string },
) {
  if (input.projectId) {
    const project = await getProjectInOrganization(pool, input.projectId, organizationId)
    if (!project) {
      return { data: [], meta: { page: input.page, limit: input.limit, total: 0 } }
    }
  }
  const total = await countClientVisibleDocuments(pool, organizationId, input.projectId)
  const offset = (input.page - 1) * input.limit
  const documents = await listClientVisibleDocuments(pool, organizationId, {
    offset,
    limit: input.limit,
    projectId: input.projectId,
  })
  return {
    data: documents.map(toDocumentPublic),
    meta: { page: input.page, limit: input.limit, total },
  }
}

export async function getClientDocument(pool: Pool, organizationId: string, id: string) {
  const document = await getClientVisibleDocument(pool, id, organizationId)
  if (!document) throw notFoundError('Document not found.')
  return toDocumentPublic(document)
}
