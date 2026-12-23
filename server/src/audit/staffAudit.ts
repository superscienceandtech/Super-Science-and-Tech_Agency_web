import type { Pool, PoolClient } from '../db/pool.ts'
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
  | 'COMMERCIAL_ACCOUNT_CREATED'
  | 'COMMERCIAL_ACCOUNT_UPDATED'
  | 'PROPOSAL_CREATED'
  | 'PROPOSAL_UPDATED'
  | 'PROPOSAL_SENT'
  | 'PROPOSAL_ACCEPTED'
  | 'PROPOSAL_REJECTED'
  | 'CONTRACT_CREATED'
  | 'CONTRACT_UPDATED'
  | 'CONTRACT_ACTIVATED'
  | 'INVOICE_CREATED'
  | 'INVOICE_UPDATED'
  | 'INVOICE_ISSUED'
  | 'INVOICE_VOIDED'
  | 'PAYMENT_CREATED'
  | 'PAYMENT_SUCCEEDED'
  | 'PAYMENT_FAILED'
  | 'PAYMENT_CANCELLED'
  | 'PAYMENT_REFUNDED'
  | 'ANALYTICS_REPORT_EXPORTED'
  | 'ANALYTICS_REPORT_SCHEDULE_UPDATED'
  | 'ANALYTICS_REPORT_SCHEDULE_DELETED'
  | 'ORGANIZATION_TIMEZONE_CHANGED'
  | 'SUPPORT_SLA_POLICY_UPDATED'

/** Pass a transaction client to make the audit row commit or roll back with the change it records. */
export function recordStaffAudit(
  db: Pool | PoolClient,
  actor: StaffActor,
  event: {
    action: StaffAuditAction
    resourceType: string
    resourceId: string
    organizationId?: string | null
    metadata?: Record<string, string | number | boolean | null>
  },
): Promise<void> {
  return recordAudit(db, {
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
