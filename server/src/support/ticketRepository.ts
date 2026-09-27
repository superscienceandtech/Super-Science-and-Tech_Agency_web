import type { Pool, PoolClient } from '../db/pool.ts'
import { containsPattern, pageSql, SqlWhere, type PageInput, type PageResult } from '../repositories/crmQuery.ts'
import type { SenderType, Ticket, TicketCategory, TicketMessage, TicketPriority, TicketStatus } from './types.ts'

type Db = Pool | PoolClient

type TicketRow = {
  id: string
  created_at: Date
  updated_at: Date
  organization_id: string
  organization_name: string
  ticket_number: string
  subject: string
  status: TicketStatus
  priority: TicketPriority
  category: TicketCategory
  creator_type: SenderType
  created_by_client_user_id: string | null
  created_by_staff_user_id: string | null
  creator_name: string | null
  assigned_staff_user_id: string | null
  assignee_name: string | null
  last_message_at: Date
  resolved_at: Date | null
  closed_at: Date | null
  message_count: number
}

const TICKET_SELECT = `
  SELECT t.id, t.created_at, t.updated_at, t.organization_id, o.name AS organization_name, t.ticket_number,
         t.subject, t.status, t.priority, t.category, t.creator_type,
         t.created_by_client_user_id, t.created_by_staff_user_id, COALESCE(cu.name, cs.display_name) AS creator_name,
         t.assigned_staff_user_id, a.display_name AS assignee_name,
         t.last_message_at, t.resolved_at, t.closed_at,
         (SELECT count(*) FROM support_ticket_messages m WHERE m.ticket_id = t.id)::int AS message_count
  FROM support_tickets t
  JOIN organizations o ON o.id = t.organization_id
  LEFT JOIN client_users cu ON cu.id = t.created_by_client_user_id
  LEFT JOIN staff_users cs ON cs.id = t.created_by_staff_user_id
  LEFT JOIN staff_users a ON a.id = t.assigned_staff_user_id`

const iso = (value: Date) => value.toISOString()
const isoOrNull = (value: Date | null) => (value ? value.toISOString() : null)

function mapTicket(row: TicketRow): Ticket {
  return {
    id: row.id,
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
    organizationId: row.organization_id,
    organizationName: row.organization_name,
    ticketNumber: row.ticket_number,
    subject: row.subject,
    status: row.status,
    priority: row.priority,
    category: row.category,
    creatorType: row.creator_type,
    createdByClientUserId: row.created_by_client_user_id,
    createdByStaffUserId: row.created_by_staff_user_id,
    creatorName: row.creator_name,
    assignedStaffUserId: row.assigned_staff_user_id,
    assigneeName: row.assignee_name,
    lastMessageAt: iso(row.last_message_at),
    resolvedAt: isoOrNull(row.resolved_at),
    closedAt: isoOrNull(row.closed_at),
    messageCount: row.message_count,
  }
}

/** Restricts to one organization (client) or to a set of organizations (staff). Never widens. */
export type TicketScope = { organizationIds: string[] }

export type StaffTicketFilters = {
  q?: string
  status?: TicketStatus
  priority?: TicketPriority
  category?: TicketCategory
  assignee?: string
  organizationId?: string
}

function addTicketScope(where: SqlWhere, scope: TicketScope, organizationFilter: string | undefined) {
  if (organizationFilter) {
    if (!scope.organizationIds.includes(organizationFilter)) {
      where.add('FALSE')
      return
    }
    where.add(`t.organization_id = ${where.param(organizationFilter)}::uuid`)
    return
  }
  where.add(`t.organization_id = ANY(${where.param(scope.organizationIds)}::uuid[])`)
}

export async function listTicketsPage(
  db: Db,
  scope: TicketScope,
  filters: StaffTicketFilters & { actorStaffUserId?: string },
  page: PageInput,
): Promise<PageResult<Ticket>> {
  const where = new SqlWhere()
  addTicketScope(where, scope, filters.organizationId)
  if (filters.q) {
    const pattern = where.param(containsPattern(filters.q))
    where.add(
      `(t.subject ILIKE ${pattern} ESCAPE '\\' OR t.ticket_number ILIKE ${pattern} ESCAPE '\\' OR o.name ILIKE ${pattern} ESCAPE '\\')`,
    )
  }
  if (filters.status) where.add(`t.status = ${where.param(filters.status)}`)
  if (filters.priority) where.add(`t.priority = ${where.param(filters.priority)}`)
  if (filters.category) where.add(`t.category = ${where.param(filters.category)}`)
  if (filters.assignee === 'unassigned') where.add('t.assigned_staff_user_id IS NULL')
  else if (filters.assignee === 'me') where.add(`t.assigned_staff_user_id = ${where.param(filters.actorStaffUserId)}::uuid`)
  else if (filters.assignee) where.add(`t.assigned_staff_user_id = ${where.param(filters.assignee)}::uuid`)
  const countParams = [...where.params]
  const count = await db.query<{ total: string }>(
    `SELECT count(*)::text AS total FROM support_tickets t JOIN organizations o ON o.id = t.organization_id ${where.toSql()}`,
    countParams,
  )
  const limit = pageSql(where, page)
  const result = await db.query<TicketRow>(
    `${TICKET_SELECT} ${where.toSql()} ORDER BY t.updated_at DESC, t.id DESC ${limit}`,
    where.params,
  )
  return { rows: result.rows.map(mapTicket), total: Number(count.rows[0]?.total ?? 0) }
}

export async function getTicketInScope(db: Db, id: string, scope: TicketScope): Promise<Ticket | undefined> {
  const result = await db.query<TicketRow>(`${TICKET_SELECT} WHERE t.id = $1 AND t.organization_id = ANY($2::uuid[])`, [
    id,
    scope.organizationIds,
  ])
  return result.rows[0] ? mapTicket(result.rows[0]) : undefined
}

export async function getTicketByNumber(db: Db, ticketNumber: string, organizationId: string): Promise<Ticket | undefined> {
  const result = await db.query<TicketRow>(`${TICKET_SELECT} WHERE t.ticket_number = $1 AND t.organization_id = $2`, [
    ticketNumber,
    organizationId,
  ])
  return result.rows[0] ? mapTicket(result.rows[0]) : undefined
}

export type LockedTicket = {
  id: string
  organizationId: string
  ticketNumber: string
  subject: string
  status: TicketStatus
  priority: TicketPriority
  category: TicketCategory
  creatorType: SenderType
  createdByClientUserId: string | null
  assignedStaffUserId: string | null
}

type LockedRow = {
  id: string
  organization_id: string
  ticket_number: string
  subject: string
  status: TicketStatus
  priority: TicketPriority
  category: TicketCategory
  creator_type: SenderType
  created_by_client_user_id: string | null
  assigned_staff_user_id: string | null
}

const LOCK_SELECT = `SELECT id, organization_id, ticket_number, subject, status, priority, category, creator_type,
                            created_by_client_user_id, assigned_staff_user_id
                     FROM support_tickets`

function mapLocked(row: LockedRow): LockedTicket {
  return {
    id: row.id,
    organizationId: row.organization_id,
    ticketNumber: row.ticket_number,
    subject: row.subject,
    status: row.status,
    priority: row.priority,
    category: row.category,
    creatorType: row.creator_type,
    createdByClientUserId: row.created_by_client_user_id,
    assignedStaffUserId: row.assigned_staff_user_id,
  }
}

/** Row-locks a ticket for the rest of the transaction so concurrent changes serialize. */
export async function lockTicketInScope(client: PoolClient, id: string, scope: TicketScope): Promise<LockedTicket | undefined> {
  const result = await client.query<LockedRow>(`${LOCK_SELECT} WHERE id = $1 AND organization_id = ANY($2::uuid[]) FOR UPDATE`, [
    id,
    scope.organizationIds,
  ])
  return result.rows[0] ? mapLocked(result.rows[0]) : undefined
}

export async function lockTicketByNumber(
  client: PoolClient,
  ticketNumber: string,
  organizationId: string,
): Promise<LockedTicket | undefined> {
  const result = await client.query<LockedRow>(`${LOCK_SELECT} WHERE ticket_number = $1 AND organization_id = $2 FOR UPDATE`, [
    ticketNumber,
    organizationId,
  ])
  return result.rows[0] ? mapLocked(result.rows[0]) : undefined
}

export async function insertTicket(
  client: PoolClient,
  input: {
    organizationId: string
    ticketNumber: string
    subject: string
    priority: TicketPriority
    category: TicketCategory
    creatorType: SenderType
    createdByClientUserId: string | null
    createdByStaffUserId: string | null
  },
): Promise<string> {
  const result = await client.query<{ id: string }>(
    `INSERT INTO support_tickets (
       organization_id, ticket_number, subject, priority, category, creator_type,
       created_by_client_user_id, created_by_staff_user_id
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     RETURNING id`,
    [
      input.organizationId,
      input.ticketNumber,
      input.subject,
      input.priority,
      input.category,
      input.creatorType,
      input.createdByClientUserId,
      input.createdByStaffUserId,
    ],
  )
  return result.rows[0].id
}

export async function insertTicketMessage(
  client: PoolClient,
  input: { ticketId: string; senderType: SenderType; senderClientUserId: string | null; senderStaffUserId: string | null; body: string },
): Promise<{ id: string; createdAt: Date }> {
  const result = await client.query<{ id: string; created_at: Date }>(
    `INSERT INTO support_ticket_messages (ticket_id, sender_type, sender_client_user_id, sender_staff_user_id, body)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING id, created_at`,
    [input.ticketId, input.senderType, input.senderClientUserId, input.senderStaffUserId, input.body],
  )
  await client.query('UPDATE support_tickets SET last_message_at = $2 WHERE id = $1', [input.ticketId, result.rows[0].created_at])
  return { id: result.rows[0].id, createdAt: result.rows[0].created_at }
}

export async function setTicketStatus(client: PoolClient, id: string, status: TicketStatus) {
  await client.query(
    `UPDATE support_tickets
     SET status = $2::text,
         resolved_at = CASE WHEN $2::text = 'RESOLVED' THEN now() WHEN $2::text = 'OPEN' THEN NULL ELSE resolved_at END,
         closed_at = CASE WHEN $2::text = 'CLOSED' THEN now() ELSE closed_at END
     WHERE id = $1`,
    [id, status],
  )
}

export async function setTicketPriority(client: PoolClient, id: string, priority: TicketPriority) {
  await client.query('UPDATE support_tickets SET priority = $2 WHERE id = $1', [id, priority])
}

export async function setTicketCategory(client: PoolClient, id: string, category: TicketCategory) {
  await client.query('UPDATE support_tickets SET category = $2 WHERE id = $1', [id, category])
}

export async function setTicketAssignee(client: PoolClient, id: string, staffUserId: string | null) {
  await client.query('UPDATE support_tickets SET assigned_staff_user_id = $2 WHERE id = $1', [id, staffUserId])
}

type MessageRow = {
  id: string
  created_at: Date
  ticket_id: string
  sender_type: SenderType
  sender_client_user_id: string | null
  sender_staff_user_id: string | null
  sender_name: string | null
  body: string
}

const MESSAGE_SELECT = `
  SELECT m.id, m.created_at, m.ticket_id, m.sender_type, m.sender_client_user_id, m.sender_staff_user_id,
         COALESCE(cu.name, su.display_name) AS sender_name, m.body
  FROM support_ticket_messages m
  LEFT JOIN client_users cu ON cu.id = m.sender_client_user_id
  LEFT JOIN staff_users su ON su.id = m.sender_staff_user_id`

function mapMessage(row: MessageRow): TicketMessage {
  return {
    id: row.id,
    createdAt: iso(row.created_at),
    ticketId: row.ticket_id,
    senderType: row.sender_type,
    senderClientUserId: row.sender_client_user_id,
    senderStaffUserId: row.sender_staff_user_id,
    senderName: row.sender_name,
    body: row.body,
  }
}

export async function listTicketMessages(db: Db, ticketId: string, page: PageInput): Promise<PageResult<TicketMessage>> {
  const count = await db.query<{ total: string }>(
    'SELECT count(*)::text AS total FROM support_ticket_messages WHERE ticket_id = $1',
    [ticketId],
  )
  const result = await db.query<MessageRow>(
    `${MESSAGE_SELECT} WHERE m.ticket_id = $1 ORDER BY m.created_at, m.id LIMIT $2 OFFSET $3`,
    [ticketId, page.limit, (page.page - 1) * page.limit],
  )
  return { rows: result.rows.map(mapMessage), total: Number(count.rows[0]?.total ?? 0) }
}

/** The message and its 1-based position in the thread. */
export async function getTicketMessage(
  db: Db,
  ticketId: string,
  messageId: string,
): Promise<{ message: TicketMessage; position: number } | undefined> {
  const result = await db.query<MessageRow & { position: number }>(
    `SELECT m.id, m.created_at, m.ticket_id, m.sender_type, m.sender_client_user_id, m.sender_staff_user_id,
            COALESCE(cu.name, su.display_name) AS sender_name, m.body,
            (SELECT count(*) FROM support_ticket_messages p
             WHERE p.ticket_id = m.ticket_id AND (p.created_at, p.id) <= (m.created_at, m.id))::int AS position
     FROM support_ticket_messages m
     LEFT JOIN client_users cu ON cu.id = m.sender_client_user_id
     LEFT JOIN staff_users su ON su.id = m.sender_staff_user_id
     WHERE m.ticket_id = $1 AND m.id = $2`,
    [ticketId, messageId],
  )
  const row = result.rows[0]
  return row ? { message: mapMessage(row), position: row.position } : undefined
}

export async function listClientTicketsPage(
  db: Db,
  organizationId: string,
  filters: { status?: TicketStatus },
  page: PageInput,
): Promise<PageResult<Ticket>> {
  const where = new SqlWhere()
  where.add(`t.organization_id = ${where.param(organizationId)}::uuid`)
  if (filters.status) where.add(`t.status = ${where.param(filters.status)}`)
  const countParams = [...where.params]
  const count = await db.query<{ total: string }>(`SELECT count(*)::text AS total FROM support_tickets t ${where.toSql()}`, countParams)
  const limit = pageSql(where, page)
  const result = await db.query<TicketRow>(
    `${TICKET_SELECT} ${where.toSql()} ORDER BY t.updated_at DESC, t.id DESC ${limit}`,
    where.params,
  )
  return { rows: result.rows.map(mapTicket), total: Number(count.rows[0]?.total ?? 0) }
}

export type EligibleStaff = { id: string; displayName: string }

/**
 * ACTIVE staff with an ACTIVE membership in the organization whose roles grant the permission.
 * This is the only source for assignees and staff notification recipients.
 */
export async function listEligibleStaff(
  db: Db,
  input: { organizationId: string; permission: string; candidateIds?: string[] },
): Promise<EligibleStaff[]> {
  const params: unknown[] = [input.organizationId, input.permission]
  let candidates = ''
  if (input.candidateIds) {
    params.push(input.candidateIds)
    candidates = 'AND su.id = ANY($3::uuid[])'
  }
  const result = await db.query<{ id: string; display_name: string }>(
    `SELECT su.id, su.display_name
     FROM staff_users su
     WHERE su.status = 'ACTIVE'
       AND EXISTS (
         SELECT 1 FROM staff_user_organizations suo
         JOIN organizations o ON o.id = suo.organization_id
         WHERE suo.staff_user_id = su.id AND suo.organization_id = $1::uuid AND o.status = 'ACTIVE'
       )
       AND EXISTS (
         SELECT 1 FROM staff_user_roles sur
         JOIN role_permissions rp ON rp.role_id = sur.role_id
         JOIN permissions p ON p.id = rp.permission_id
         WHERE sur.staff_user_id = su.id AND p.key = $2
       )
       ${candidates}
     ORDER BY su.display_name, su.id`,
    params,
  )
  return result.rows.map((row) => ({ id: row.id, displayName: row.display_name }))
}

/** ACTIVE client users with a membership in the ACTIVE organization whose role grants portal.support.read. */
export async function listEligibleClients(db: Db, input: { organizationId: string; candidateIds?: string[] }): Promise<string[]> {
  const params: unknown[] = [input.organizationId]
  let candidates = ''
  if (input.candidateIds) {
    params.push(input.candidateIds)
    candidates = 'AND cu.id = ANY($2::uuid[])'
  }
  const result = await db.query<{ id: string }>(
    `SELECT cu.id
     FROM client_users cu
     JOIN client_user_organizations cuo ON cuo.client_user_id = cu.id AND cuo.organization_id = $1::uuid
     JOIN organizations o ON o.id = cuo.organization_id AND o.status = 'ACTIVE'
     WHERE cu.status = 'ACTIVE'
       AND EXISTS (
         SELECT 1 FROM client_role_permissions rp
         JOIN client_permissions p ON p.id = rp.permission_id
         WHERE rp.role_id = cuo.role_id AND p.key = 'portal.support.read'
       )
       ${candidates}
     ORDER BY cu.id`,
    params,
  )
  return result.rows.map((row) => row.id)
}

/** Client users who opened or replied on the ticket. */
export async function listClientParticipants(db: Db, ticketId: string): Promise<string[]> {
  const result = await db.query<{ id: string }>(
    `SELECT created_by_client_user_id AS id FROM support_tickets WHERE id = $1 AND created_by_client_user_id IS NOT NULL
     UNION
     SELECT DISTINCT sender_client_user_id AS id FROM support_ticket_messages
     WHERE ticket_id = $1 AND sender_client_user_id IS NOT NULL`,
    [ticketId],
  )
  return result.rows.map((row) => row.id)
}
