import { recordAudit } from '../audit/audit.ts'
import type { PoolClient } from '../db/pool.ts'

export type SupportActor =
  | { type: 'CLIENT'; clientUserId: string; requestId?: string }
  | { type: 'STAFF'; staffUserId: string; requestId?: string }

export type SupportAuditAction =
  | 'SUPPORT_TICKET_CREATED'
  | 'SUPPORT_TICKET_STATUS_CHANGED'
  | 'SUPPORT_TICKET_PRIORITY_CHANGED'
  | 'SUPPORT_TICKET_CATEGORY_CHANGED'
  | 'SUPPORT_TICKET_ASSIGNED'
  | 'SUPPORT_TICKET_UNASSIGNED'
  | 'SUPPORT_TICKET_MESSAGE_CREATED'

export function actorId(actor: SupportActor): string {
  return actor.type === 'CLIENT' ? actor.clientUserId : actor.staffUserId
}

/**
 * Runs on the transaction client, so a failed audit write rolls the change back (503 AUDIT_UNAVAILABLE).
 * Metadata carries identifiers and enum values only, never subjects or message bodies.
 */
export function recordSupportAudit(
  client: PoolClient,
  actor: SupportActor,
  event: {
    action: SupportAuditAction
    ticketId: string
    organizationId: string
    metadata: Record<string, string | number | boolean | null>
  },
) {
  return recordAudit(client, {
    actorType: actor.type,
    actorId: actorId(actor),
    organizationId: event.organizationId,
    action: event.action,
    resourceType: 'support_ticket',
    resourceId: event.ticketId,
    outcome: 'SUCCESS',
    requestId: actor.requestId,
    metadata: event.metadata,
  })
}
