import type { PoolClient } from '../db/pool.ts'
import { NOTIFICATION_TYPES, type NotificationRequest } from './types.ts'

const TITLE_MAX = 200
const BODY_MAX = 500

function clip(value: string, max: number) {
  return value.length > max ? `${value.slice(0, max - 1)}…` : value
}

/**
 * Persists in-app notifications inside the caller's transaction, so they commit or roll back with the
 * business change that caused them. Recipients who turned the category off are skipped, duplicates
 * within a request collapse, and the (recipient, eventKey) unique index makes retries idempotent.
 * Callers must pass only recipients already checked against the organization and permissions.
 */
export async function createNotifications(client: PoolClient, request: NotificationRequest): Promise<number> {
  const seen = new Set<string>()
  const types: string[] = []
  const clientIds: Array<string | null> = []
  const staffIds: Array<string | null> = []
  for (const recipient of request.recipients) {
    const key = recipient.type === 'CLIENT' ? `C:${recipient.clientUserId}` : `S:${recipient.staffUserId}`
    if (seen.has(key)) continue
    seen.add(key)
    types.push(recipient.type)
    clientIds.push(recipient.type === 'CLIENT' ? recipient.clientUserId : null)
    staffIds.push(recipient.type === 'STAFF' ? recipient.staffUserId : null)
  }
  if (types.length === 0) return 0
  const { category } = NOTIFICATION_TYPES[request.type]
  const result = await client.query(
    `INSERT INTO notifications (
       recipient_type, client_user_id, staff_user_id, organization_id, type, category, title, body, support_ticket_id, event_key
     )
     SELECT r.recipient_type, r.client_user_id, r.staff_user_id, $4, $5, $6, $7, $8, $9, $10
     FROM unnest($1::text[], $2::uuid[], $3::uuid[]) AS r(recipient_type, client_user_id, staff_user_id)
     WHERE NOT EXISTS (
         SELECT 1 FROM client_notification_preferences cp
         WHERE cp.client_user_id = r.client_user_id AND cp.category = $6 AND NOT cp.in_app_enabled
       )
       AND NOT EXISTS (
         SELECT 1 FROM staff_notification_preferences sp
         WHERE sp.staff_user_id = r.staff_user_id AND sp.category = $6 AND NOT sp.in_app_enabled
       )
     ON CONFLICT DO NOTHING`,
    [
      types,
      clientIds,
      staffIds,
      request.organizationId,
      request.type,
      category,
      clip(request.title, TITLE_MAX),
      clip(request.body, BODY_MAX),
      request.supportTicketId ?? null,
      request.eventKey,
    ],
  )
  return result.rowCount ?? 0
}
