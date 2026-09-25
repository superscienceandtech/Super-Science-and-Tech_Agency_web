import type { Pool, PoolClient } from '../db/pool.ts'
import type { ClientDocument, DocumentStatus, DocumentVisibility } from './types.ts'

type Db = Pool | PoolClient

const iso = (value: Date | string) => new Date(value).toISOString()

function mapDocument(row: Record<string, unknown>): ClientDocument {
  return {
    id: String(row.id),
    createdAt: iso(String(row.created_at)),
    updatedAt: iso(String(row.updated_at)),
    organizationId: String(row.organization_id),
    projectId: row.project_id ? String(row.project_id) : null,
    name: String(row.name),
    description: String(row.description),
    mimeType: row.mime_type ? String(row.mime_type) : null,
    sizeBytes: row.size_bytes === null || row.size_bytes === undefined ? null : Number(row.size_bytes),
    storageKey: row.storage_key ? String(row.storage_key) : null,
    visibility: row.visibility as DocumentVisibility,
    status: row.status as DocumentStatus,
  }
}

export async function insertDocument(
  db: Db,
  input: {
    organizationId: string
    projectId?: string
    name: string
    description: string
    mimeType?: string
    sizeBytes?: number
    storageKey?: string
    visibility: DocumentVisibility
    status: DocumentStatus
  },
): Promise<ClientDocument> {
  const result = await db.query(
    `INSERT INTO client_documents (
       organization_id, project_id, name, description, mime_type, size_bytes, storage_key, visibility, status
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
     RETURNING *`,
    [
      input.organizationId,
      input.projectId ?? null,
      input.name,
      input.description,
      input.mimeType ?? null,
      input.sizeBytes ?? null,
      input.storageKey ?? null,
      input.visibility,
      input.status,
    ],
  )
  return mapDocument(result.rows[0])
}

export async function countClientVisibleDocuments(
  db: Db,
  organizationId: string,
  projectId?: string,
): Promise<number> {
  const result = projectId
    ? await db.query<{ count: string }>(
        `SELECT count(*)::text AS count
         FROM client_documents
         WHERE organization_id = $1 AND visibility = 'CLIENT' AND status = 'AVAILABLE' AND project_id = $2`,
        [organizationId, projectId],
      )
    : await db.query<{ count: string }>(
        `SELECT count(*)::text AS count
         FROM client_documents
         WHERE organization_id = $1 AND visibility = 'CLIENT' AND status = 'AVAILABLE'`,
        [organizationId],
      )
  return Number(result.rows[0]?.count ?? 0)
}

export async function listClientVisibleDocuments(
  db: Db,
  organizationId: string,
  input: { offset: number; limit: number; projectId?: string },
): Promise<ClientDocument[]> {
  const result = input.projectId
    ? await db.query(
        `SELECT * FROM client_documents
         WHERE organization_id = $1 AND visibility = 'CLIENT' AND status = 'AVAILABLE' AND project_id = $4
         ORDER BY created_at DESC, id DESC
         OFFSET $2 LIMIT $3`,
        [organizationId, input.offset, input.limit, input.projectId],
      )
    : await db.query(
        `SELECT * FROM client_documents
         WHERE organization_id = $1 AND visibility = 'CLIENT' AND status = 'AVAILABLE'
         ORDER BY created_at DESC, id DESC
         OFFSET $2 LIMIT $3`,
        [organizationId, input.offset, input.limit],
      )
  return result.rows.map(mapDocument)
}

export async function getClientVisibleDocument(
  db: Db,
  id: string,
  organizationId: string,
): Promise<ClientDocument | undefined> {
  const result = await db.query(
    `SELECT * FROM client_documents
     WHERE id = $1 AND organization_id = $2 AND visibility = 'CLIENT' AND status = 'AVAILABLE'`,
    [id, organizationId],
  )
  return result.rows[0] ? mapDocument(result.rows[0]) : undefined
}
