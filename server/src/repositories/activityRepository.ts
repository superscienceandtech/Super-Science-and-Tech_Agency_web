import type { Pool, PoolClient } from '../db/pool.ts'
import type { Activity, ActivityType } from '../domain/types.ts'
import { mapActivity } from './mappers.ts'

type Db = Pool | PoolClient

export async function listActivitiesForLead(db: Db, leadId: string): Promise<Activity[]> {
  const result = await db.query('SELECT * FROM activities WHERE lead_id = $1 ORDER BY created_at ASC', [leadId])
  return result.rows.map(mapActivity)
}

export async function insertActivity(
  db: Db,
  input: { type: ActivityType; leadId: string; description: string; createdBy?: string },
): Promise<Activity> {
  const result = await db.query(
    `INSERT INTO activities (type, lead_id, description, created_by)
     VALUES ($1, $2, $3, $4)
     RETURNING *`,
    [input.type, input.leadId, input.description, input.createdBy ?? 'system'],
  )
  return mapActivity(result.rows[0])
}
