import type { Pool, PoolClient } from '../db/pool.ts'
import { log } from '../logging/logger.ts'
import { HttpError } from '../validation/errors.ts'

export type AuditActorType = 'CLIENT' | 'STAFF' | 'SYSTEM'
export type AuditOutcome = 'SUCCESS' | 'FAILURE'

export type AuditEvent = {
  actorType: AuditActorType
  actorId?: string | null
  organizationId?: string | null
  action: string
  resourceType?: string | null
  resourceId?: string | null
  outcome: AuditOutcome
  requestId?: string
  metadata?: Record<string, string | number | boolean | null>
}

const SENSITIVE = /password|token|secret|recovery|cookie|authorization|storagekey|storage_key|bucket|credential/i

export function sanitizeAuditMetadata(
  metadata: Record<string, string | number | boolean | null> | undefined,
): Record<string, string | number | boolean | null> {
  const safe: Record<string, string | number | boolean | null> = {}
  for (const [key, value] of Object.entries(metadata ?? {})) {
    if (SENSITIVE.test(key)) continue
    if (typeof value === 'string' && SENSITIVE.test(value)) continue
    safe[key] = value
  }
  return safe
}

export async function recordAudit(pool: Pool | PoolClient, event: AuditEvent): Promise<void> {
  const metadata = sanitizeAuditMetadata(event.metadata)
  try {
    await pool.query(
      `INSERT INTO security_audit_events (
         occurred_at, actor_type, actor_id, organization_id, action, resource_type, resource_id, outcome, request_id, metadata
       ) VALUES (clock_timestamp(), $1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb)`,
      [
        event.actorType,
        event.actorId ?? null,
        event.organizationId ?? null,
        event.action,
        event.resourceType ?? null,
        event.resourceId ?? null,
        event.outcome,
        event.requestId ?? null,
        JSON.stringify(metadata),
      ],
    )
  } catch (error) {
    log('error', 'audit_write_failed', { action: event.action, outcome: event.outcome })
    if (error instanceof HttpError) throw error
    throw new HttpError(503, 'AUDIT_UNAVAILABLE', 'The service is temporarily unavailable.')
  }
}
