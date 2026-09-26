import type { Pool } from '../db/pool.ts'
import { recordAudit } from './audit.ts'

export type StaffActor = {
  staffUserId: string
  requestId?: string
}

export type StaffAuditAction =
  | 'LEAD_CREATED'
  | 'LEAD_ASSIGNED'
  | 'LEAD_STATUS_CHANGED'
  | 'COMPANY_CREATED'
  | 'CONTACT_CREATED'
  | 'ACTIVITY_CREATED'
  | 'STAFF_ROLE_ASSIGNED'
  | 'STAFF_ROLE_REMOVED'
  | 'STAFF_DISABLED'
  | 'STAFF_ENABLED'

export function recordStaffAudit(
  pool: Pool,
  actor: StaffActor,
  event: {
    action: StaffAuditAction
    resourceType: string
    resourceId: string
    organizationId?: string | null
    metadata?: Record<string, string | number | boolean | null>
  },
): Promise<void> {
  return recordAudit(pool, {
    actorType: 'STAFF',
    actorId: actor.staffUserId,
    organizationId: event.organizationId ?? null,
    action: event.action,
    resourceType: event.resourceType,
    resourceId: event.resourceId,
    outcome: 'SUCCESS',
    requestId: actor.requestId,
    metadata: event.metadata,
  })
}
