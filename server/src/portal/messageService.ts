import { recordAudit } from '../audit/audit.ts'
import type { Pool } from '../db/pool.ts'
import { getOrganizationById } from '../repositories/organizationRepository.ts'
import { notFoundError, validationError } from '../validation/errors.ts'
import {
  countConversationsForOrganization,
  countMessagesForConversation,
  getConversationInOrganization,
  insertConversation,
  insertMessage,
  listConversationsForOrganization,
  listMessagesForConversation,
} from './conversationRepository.ts'
import { toConversationPublic, toMessagePublic } from './dtos.ts'
import type { ConversationStatus, MessageSenderType } from './types.ts'

export async function createConversationRecord(
  pool: Pool,
  input: { organizationId: string; subject: string; status?: ConversationStatus },
) {
  const organization = await getOrganizationById(pool, input.organizationId)
  if (!organization) throw validationError('organizationId does not match an existing organization.')
  return insertConversation(pool, {
    organizationId: organization.id,
    subject: input.subject.trim(),
    status: input.status ?? 'OPEN',
  })
}

export async function createInternalMessage(
  pool: Pool,
  input: { conversationId: string; senderType: MessageSenderType; senderId: string; body: string },
) {
  return insertMessage(pool, input)
}

export async function listClientConversations(
  pool: Pool,
  organizationId: string,
  input: { page: number; limit: number },
) {
  const total = await countConversationsForOrganization(pool, organizationId)
  const offset = (input.page - 1) * input.limit
  const conversations = await listConversationsForOrganization(pool, organizationId, {
    offset,
    limit: input.limit,
  })
  return {
    data: conversations.map(toConversationPublic),
    meta: { page: input.page, limit: input.limit, total },
  }
}

export async function getClientConversation(
  pool: Pool,
  organizationId: string,
  id: string,
  input: { page: number; limit: number },
) {
  const conversation = await getConversationInOrganization(pool, id, organizationId)
  if (!conversation) throw notFoundError('Conversation not found.')
  const total = await countMessagesForConversation(pool, conversation.id)
  const offset = (input.page - 1) * input.limit
  const messages = await listMessagesForConversation(pool, conversation.id, { offset, limit: input.limit })
  return {
    data: {
      ...toConversationPublic(conversation),
      messages: messages.map(toMessagePublic),
    },
    meta: { page: input.page, limit: input.limit, total },
  }
}

export async function createClientConversation(
  pool: Pool,
  organizationId: string,
  subject: string,
  actor?: { clientUserId: string; requestId?: string },
) {
  const conversation = await insertConversation(pool, { organizationId, subject })
  if (actor) {
    await recordAudit(pool, {
      actorType: 'CLIENT',
      actorId: actor.clientUserId,
      organizationId,
      action: 'CLIENT_CONVERSATION_CREATED',
      resourceType: 'conversation',
      resourceId: conversation.id,
      outcome: 'SUCCESS',
      requestId: actor.requestId,
    })
  }
  return toConversationPublic(conversation)
}

export async function createClientMessage(
  pool: Pool,
  input: { organizationId: string; conversationId: string; clientUserId: string; body: string; requestId?: string },
) {
  const conversation = await getConversationInOrganization(pool, input.conversationId, input.organizationId)
  if (!conversation) throw notFoundError('Conversation not found.')
  const message = await insertMessage(pool, {
    conversationId: conversation.id,
    senderType: 'CLIENT',
    senderId: input.clientUserId,
    body: input.body,
  })
  await recordAudit(pool, {
    actorType: 'CLIENT',
    actorId: input.clientUserId,
    organizationId: input.organizationId,
    action: 'CLIENT_MESSAGE_CREATED',
    resourceType: 'message',
    resourceId: message.id,
    outcome: 'SUCCESS',
    requestId: input.requestId,
  })
  return toMessagePublic(message)
}
