import type { Pool, PoolClient } from '../db/pool.ts'
import type { Conversation, ConversationStatus, Message, MessageSenderType } from './types.ts'

type Db = Pool | PoolClient

const iso = (value: Date | string) => new Date(value).toISOString()

function mapConversation(row: Record<string, unknown>): Conversation {
  return {
    id: String(row.id),
    createdAt: iso(String(row.created_at)),
    updatedAt: iso(String(row.updated_at)),
    organizationId: String(row.organization_id),
    subject: String(row.subject),
    status: row.status as ConversationStatus,
  }
}

function mapMessage(row: Record<string, unknown>): Message {
  return {
    id: String(row.id),
    createdAt: iso(String(row.created_at)),
    conversationId: String(row.conversation_id),
    senderType: row.sender_type as MessageSenderType,
    senderId: String(row.sender_id),
    body: String(row.body),
  }
}

export async function insertConversation(
  db: Db,
  input: { organizationId: string; subject: string; status?: ConversationStatus },
): Promise<Conversation> {
  const result = await db.query(
    `INSERT INTO client_conversations (organization_id, subject, status)
     VALUES ($1, $2, $3)
     RETURNING *`,
    [input.organizationId, input.subject, input.status ?? 'OPEN'],
  )
  return mapConversation(result.rows[0])
}

export async function countConversationsForOrganization(db: Db, organizationId: string): Promise<number> {
  const result = await db.query<{ count: string }>(
    'SELECT count(*)::text AS count FROM client_conversations WHERE organization_id = $1',
    [organizationId],
  )
  return Number(result.rows[0]?.count ?? 0)
}

export async function listConversationsForOrganization(
  db: Db,
  organizationId: string,
  input: { offset: number; limit: number },
): Promise<Conversation[]> {
  const result = await db.query(
    `SELECT * FROM client_conversations
     WHERE organization_id = $1
     ORDER BY updated_at DESC, id DESC
     OFFSET $2 LIMIT $3`,
    [organizationId, input.offset, input.limit],
  )
  return result.rows.map(mapConversation)
}

export async function getConversationInOrganization(
  db: Db,
  id: string,
  organizationId: string,
): Promise<Conversation | undefined> {
  const result = await db.query(
    'SELECT * FROM client_conversations WHERE id = $1 AND organization_id = $2',
    [id, organizationId],
  )
  return result.rows[0] ? mapConversation(result.rows[0]) : undefined
}

export async function insertMessage(
  db: Db,
  input: { conversationId: string; senderType: MessageSenderType; senderId: string; body: string },
): Promise<Message> {
  const result = await db.query(
    `INSERT INTO client_messages (conversation_id, sender_type, sender_id, body)
     VALUES ($1, $2, $3, $4)
     RETURNING *`,
    [input.conversationId, input.senderType, input.senderId, input.body],
  )
  await db.query('UPDATE client_conversations SET updated_at = now() WHERE id = $1', [input.conversationId])
  return mapMessage(result.rows[0])
}

export async function countMessagesForConversation(db: Db, conversationId: string): Promise<number> {
  const result = await db.query<{ count: string }>(
    'SELECT count(*)::text AS count FROM client_messages WHERE conversation_id = $1',
    [conversationId],
  )
  return Number(result.rows[0]?.count ?? 0)
}

export async function listMessagesForConversation(
  db: Db,
  conversationId: string,
  input: { offset: number; limit: number },
): Promise<Message[]> {
  const result = await db.query(
    `SELECT * FROM client_messages
     WHERE conversation_id = $1
     ORDER BY created_at ASC, id ASC
     OFFSET $2 LIMIT $3`,
    [conversationId, input.offset, input.limit],
  )
  return result.rows.map(mapMessage)
}
