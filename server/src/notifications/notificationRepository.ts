import type { Pool } from '../db/pool.ts'
import { pageSql, SqlWhere, type PageInput } from '../repositories/crmQuery.ts'
import type { Notification, NotificationCategory, NotificationType } from './types.ts'

/**
 * Whose notifications a request may touch, derived only from the session.
 * Clients see their own rows for the active organization; staff see their own rows for organizations
 * they still actively belong to. Categories the caller can no longer read are hidden.
 */
export type NotificationOwner =
  | { kind: 'CLIENT'; clientUserId: string; organizationId: string; categories: NotificationCategory[] }
  | { kind: 'STAFF'; staffUserId: string; organizationIds: string[]; categories: NotificationCategory[] }

function ownerWhere(owner: NotificationOwner): SqlWhere {
  const where = new SqlWhere()
  if (owner.kind === 'CLIENT') {
    where.add(`n.recipient_type = 'CLIENT'`)
    where.add(`n.client_user_id = ${where.param(owner.clientUserId)}::uuid`)
    where.add(`n.organization_id = ${where.param(owner.organizationId)}::uuid`)
  } else {
    where.add(`n.recipient_type = 'STAFF'`)
    where.add(`n.staff_user_id = ${where.param(owner.staffUserId)}::uuid`)
    where.add(`n.organization_id = ANY(${where.param(owner.organizationIds)}::uuid[])`)
  }
  where.add(`n.category = ANY(${where.param(owner.categories)}::text[])`)
  return where
}

type NotificationRow = {
  id: string
  created_at: Date
  read_at: Date | null
  type: NotificationType
  category: NotificationCategory
  title: string
  body: string
  organization_id: string
  organization_name: string
  support_ticket_id: string | null
  ticket_number: string | null
}

const SELECT = `
  SELECT n.id, n.created_at, n.read_at, n.type, n.category, n.title, n.body, n.organization_id,
         o.name AS organization_name, n.support_ticket_id, t.ticket_number
  FROM notifications n
  JOIN organizations o ON o.id = n.organization_id
  LEFT JOIN support_tickets t ON t.id = n.support_ticket_id`

function mapRow(row: NotificationRow): Notification {
  return {
    id: row.id,
    createdAt: row.created_at.toISOString(),
    readAt: row.read_at ? row.read_at.toISOString() : null,
    type: row.type,
    category: row.category,
    title: row.title,
    body: row.body,
    organizationId: row.organization_id,
    organizationName: row.organization_name,
    supportTicketId: row.support_ticket_id,
    ticketNumber: row.ticket_number,
  }
}

export async function listNotificationsPage(pool: Pool, owner: NotificationOwner, filters: { unread?: boolean }, page: PageInput) {
  const where = ownerWhere(owner)
  const unreadWhere = ownerWhere(owner)
  unreadWhere.add('n.read_at IS NULL')
  if (filters.unread) where.add('n.read_at IS NULL')
  const [count, unread] = await Promise.all([
    pool.query<{ total: string }>(`SELECT count(*)::text AS total FROM notifications n ${where.toSql()}`, [...where.params]),
    pool.query<{ total: string }>(`SELECT count(*)::text AS total FROM notifications n ${unreadWhere.toSql()}`, unreadWhere.params),
  ])
  const limit = pageSql(where, page)
  const result = await pool.query<NotificationRow>(
    `${SELECT} ${where.toSql()} ORDER BY n.created_at DESC, n.id DESC ${limit}`,
    where.params,
  )
  return {
    rows: result.rows.map(mapRow),
    total: Number(count.rows[0]?.total ?? 0),
    unread: Number(unread.rows[0]?.total ?? 0),
  }
}

export async function getNotification(pool: Pool, owner: NotificationOwner, id: string): Promise<Notification | undefined> {
  const where = ownerWhere(owner)
  where.add(`n.id = ${where.param(id)}::uuid`)
  const result = await pool.query<NotificationRow>(`${SELECT} ${where.toSql()}`, where.params)
  return result.rows[0] ? mapRow(result.rows[0]) : undefined
}

export async function markNotificationRead(pool: Pool, owner: NotificationOwner, id: string): Promise<boolean> {
  const where = ownerWhere(owner)
  where.add(`n.id = ${where.param(id)}::uuid`)
  const result = await pool.query(`UPDATE notifications n SET read_at = COALESCE(n.read_at, now()) ${where.toSql()}`, where.params)
  return (result.rowCount ?? 0) > 0
}

export async function markAllNotificationsRead(pool: Pool, owner: NotificationOwner): Promise<number> {
  const where = ownerWhere(owner)
  where.add('n.read_at IS NULL')
  const result = await pool.query(`UPDATE notifications n SET read_at = now() ${where.toSql()}`, where.params)
  return result.rowCount ?? 0
}

export type PreferenceOwner = { kind: 'CLIENT'; clientUserId: string } | { kind: 'STAFF'; staffUserId: string }

function preferenceTable(owner: PreferenceOwner) {
  return owner.kind === 'CLIENT'
    ? { table: 'client_notification_preferences', column: 'client_user_id', id: owner.clientUserId }
    : { table: 'staff_notification_preferences', column: 'staff_user_id', id: owner.staffUserId }
}

export async function loadPreferences(pool: Pool, owner: PreferenceOwner): Promise<Map<string, boolean>> {
  const { table, column, id } = preferenceTable(owner)
  const result = await pool.query<{ category: string; in_app_enabled: boolean }>(
    `SELECT category, in_app_enabled FROM ${table} WHERE ${column} = $1`,
    [id],
  )
  return new Map(result.rows.map((row) => [row.category, row.in_app_enabled]))
}

export async function savePreferences(
  pool: Pool,
  owner: PreferenceOwner,
  preferences: Array<{ category: NotificationCategory; inApp: boolean }>,
) {
  const { table, column, id } = preferenceTable(owner)
  for (const preference of preferences) {
    await pool.query(
      `INSERT INTO ${table} (${column}, category, in_app_enabled, updated_at)
       VALUES ($1, $2, $3, now())
       ON CONFLICT (${column}, category) DO UPDATE SET in_app_enabled = EXCLUDED.in_app_enabled, updated_at = now()`,
      [id, preference.category, preference.inApp],
    )
  }
}
