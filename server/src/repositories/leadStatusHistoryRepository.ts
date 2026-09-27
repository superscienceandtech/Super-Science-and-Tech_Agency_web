import type { Pool, PoolClient } from '../db/pool.ts'
import type { LeadStatus } from '../domain/types.ts'

/**
 * Callers pass the transaction client that writes the lead itself, so a history row and the status
 * it records commit or roll back together.
 */
export async function insertLeadStatusChange(
  db: Pool | PoolClient,
  input: {
    leadId: string
    fromStatus: LeadStatus | null
    toStatus: LeadStatus
    actorStaffUserId?: string | null
    /** Defaults to clock_timestamp(). Creation rows pass the lead's created_at so both agree. */
    changedAt?: string
  },
): Promise<void> {
  await db.query(
    `INSERT INTO lead_status_history (lead_id, from_status, to_status, changed_by_staff_user_id, changed_at)
     VALUES ($1, $2, $3, $4, COALESCE($5::timestamptz, clock_timestamp()))`,
    [input.leadId, input.fromStatus, input.toStatus, input.actorStaffUserId ?? null, input.changedAt ?? null],
  )
}
