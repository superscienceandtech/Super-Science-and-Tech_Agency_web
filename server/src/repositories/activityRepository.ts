import type { CrmScope } from '../auth/crmScope.ts'
import type { Pool, PoolClient } from '../db/pool.ts'
import type { Activity, ActivityFeedItem, ActivityType } from '../domain/types.ts'
import { addDateRange, addScope, pageSql, SqlWhere, type PageInput, type PageResult } from './crmQuery.ts'
import { mapActivity, mapActivityFeedItem } from './mappers.ts'

type Db = Pool | PoolClient

export type ActivityFeedFilters = {
  leadId?: string
  type?: ActivityType
  organizationId?: string
  from?: string
  to?: string
}

export async function listActivitiesForLead(db: Db, leadId: string): Promise<Activity[]> {
  const result = await db.query(
    `SELECT a.*, su.display_name AS actor_name
     FROM activities a
     LEFT JOIN staff_users su ON su.id = a.actor_staff_user_id
     WHERE a.lead_id = $1
     ORDER BY a.created_at ASC, a.id ASC`,
    [leadId],
  )
  return result.rows.map(mapActivity)
}

export async function listActivityFeed(
  db: Db,
  scope: CrmScope,
  filters: ActivityFeedFilters,
  page: PageInput,
): Promise<PageResult<ActivityFeedItem>> {
  const where = new SqlWhere()
  addScope(where, scope, 'l.organization_id', filters.organizationId)
  if (filters.leadId) where.add(`a.lead_id = ${where.param(filters.leadId)}::uuid`)
  if (filters.type) where.add(`a.type = ${where.param(filters.type)}`)
  addDateRange(where, 'a.created_at', filters.from, filters.to)
  const from = 'FROM activities a JOIN leads l ON l.id = a.lead_id'
  const countParams = [...where.params]
  const count = await db.query<{ total: string }>(`SELECT count(*)::text AS total ${from} ${where.toSql()}`, countParams)
  const limit = pageSql(where, page)
  const result = await db.query(
    `SELECT a.*, su.display_name AS actor_name,
            l.name AS lead_name, l.status AS lead_status, l.organization_id AS lead_organization_id
     ${from}
     LEFT JOIN staff_users su ON su.id = a.actor_staff_user_id
     ${where.toSql()}
     ORDER BY a.created_at DESC, a.id DESC
     ${limit}`,
    where.params,
  )
  return { rows: result.rows.map(mapActivityFeedItem), total: Number(count.rows[0]?.total ?? 0) }
}

export async function insertActivity(
  db: Db,
  input: { type: ActivityType; leadId: string; description: string; actorStaffUserId?: string },
): Promise<Activity> {
  const result = await db.query(
    `WITH inserted AS (
       INSERT INTO activities (type, lead_id, description, created_by, actor_staff_user_id)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING *
     )
     SELECT inserted.*, su.display_name AS actor_name
     FROM inserted
     LEFT JOIN staff_users su ON su.id = inserted.actor_staff_user_id`,
    [
      input.type,
      input.leadId,
      input.description,
      input.actorStaffUserId ? 'staff' : 'system',
      input.actorStaffUserId ?? null,
    ],
  )
  return mapActivity(result.rows[0])
}
