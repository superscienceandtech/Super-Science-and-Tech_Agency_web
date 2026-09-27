import type { Pool, PoolClient } from '../db/pool.ts'
import { withTransaction } from '../db/transaction.ts'
import { DOCUMENT_NUMBER_PATTERNS, nextDocumentNumber } from '../commercial/numbering.ts'
import type { PageInput } from '../repositories/crmQuery.ts'
import { notFoundError, validationError } from '../validation/errors.ts'
import { recordSupportAudit, type SupportActor } from './audit.ts'
import { toClientMessage, toClientTicket } from './dtos.ts'
import { notifyReply, notifyStatusChanged, notifyTicketCreated } from './supportNotifications.ts'
import {
  getTicketByNumber,
  getTicketMessage,
  insertTicket,
  insertTicketMessage,
  listClientTicketsPage,
  listTicketMessages,
  lockTicketByNumber,
  setTicketStatus,
  type LockedTicket,
} from './ticketRepository.ts'
import { assertClientTransition, assertTicketTransition, statusAfterReply } from './transitions.ts'
import type { TicketStatus } from './types.ts'
import type { ClientCreateTicketInput } from './validation.ts'

/**
 * Client support is bound to the session's active organization. The organization, sender, and
 * creator always come from the session; request bodies cannot carry them (strict schemas reject them).
 */
export type ClientSupportContext = {
  organizationId: string
  clientUserId: string
  requestId?: string
  canUpdate: boolean
}

function actorOf(context: ClientSupportContext): Extract<SupportActor, { type: 'CLIENT' }> {
  return { type: 'CLIENT', clientUserId: context.clientUserId, requestId: context.requestId }
}

export function parseTicketNumber(value: string | string[] | undefined): string {
  const raw = Array.isArray(value) ? value[0] : value
  if (!raw || !DOCUMENT_NUMBER_PATTERNS.SUPPORT_TICKET.test(raw)) throw validationError('The ticket number is invalid.')
  return raw
}

async function organizationName(client: PoolClient, organizationId: string): Promise<string> {
  const result = await client.query<{ name: string }>('SELECT name FROM organizations WHERE id = $1', [organizationId])
  return result.rows[0]?.name ?? ''
}

async function lockOrThrow(client: PoolClient, ticketNumber: string, organizationId: string): Promise<LockedTicket> {
  const ticket = await lockTicketByNumber(client, ticketNumber, organizationId)
  if (!ticket) throw notFoundError('Ticket not found.')
  return ticket
}

export async function listClientTickets(
  pool: Pool,
  context: ClientSupportContext,
  filters: { status?: TicketStatus },
  page: PageInput,
) {
  const result = await listClientTicketsPage(pool, context.organizationId, filters, page)
  return {
    data: result.rows.map((ticket) => toClientTicket(ticket, context)),
    meta: { page: page.page, limit: page.limit, total: result.total },
  }
}

export async function getClientTicket(pool: Pool, context: ClientSupportContext, ticketNumber: string) {
  const ticket = await getTicketByNumber(pool, ticketNumber, context.organizationId)
  if (!ticket) throw notFoundError('Ticket not found.')
  return toClientTicket(ticket, context)
}

export async function listClientTicketMessages(pool: Pool, context: ClientSupportContext, ticketNumber: string, page: PageInput) {
  const ticket = await getTicketByNumber(pool, ticketNumber, context.organizationId)
  if (!ticket) throw notFoundError('Ticket not found.')
  const result = await listTicketMessages(pool, ticket.id, page)
  const offset = (page.page - 1) * page.limit
  return {
    data: result.rows.map((message, index) => toClientMessage(message, offset + index + 1, context.clientUserId)),
    meta: { page: page.page, limit: page.limit, total: result.total },
  }
}

export async function createClientTicket(pool: Pool, context: ClientSupportContext, input: ClientCreateTicketInput) {
  const actor = actorOf(context)
  const ticketNumber = await withTransaction(pool, async (client) => {
    const number = await nextDocumentNumber(client, 'SUPPORT_TICKET')
    const ticketId = await insertTicket(client, {
      organizationId: context.organizationId,
      ticketNumber: number,
      subject: input.subject,
      priority: input.priority,
      category: input.category,
      creatorType: 'CLIENT',
      createdByClientUserId: context.clientUserId,
      createdByStaffUserId: null,
    })
    await insertTicketMessage(client, {
      ticketId,
      senderType: 'CLIENT',
      senderClientUserId: context.clientUserId,
      senderStaffUserId: null,
      body: input.message,
    })
    await recordSupportAudit(client, actor, {
      action: 'SUPPORT_TICKET_CREATED',
      ticketId,
      organizationId: context.organizationId,
      metadata: { ticketNumber: number, creatorType: 'CLIENT', category: input.category, priority: input.priority },
    })
    await notifyTicketCreated(
      client,
      { id: ticketId, organizationId: context.organizationId, ticketNumber: number, subject: input.subject, assignedStaffUserId: null },
      await organizationName(client, context.organizationId),
      actor,
    )
    return number
  })
  return getClientTicket(pool, context, ticketNumber)
}

export async function replyAsClient(pool: Pool, context: ClientSupportContext, ticketNumber: string, body: string) {
  const actor = actorOf(context)
  const { ticketId, messageId } = await withTransaction(pool, async (client) => {
    const ticket = await lockOrThrow(client, ticketNumber, context.organizationId)
    const next = statusAfterReply(ticket.status, 'CLIENT')
    const message = await insertTicketMessage(client, {
      ticketId: ticket.id,
      senderType: 'CLIENT',
      senderClientUserId: context.clientUserId,
      senderStaffUserId: null,
      body,
    })
    if (next !== ticket.status) {
      assertTicketTransition(ticket.status, next)
      await setTicketStatus(client, ticket.id, next)
      await recordSupportAudit(client, actor, {
        action: 'SUPPORT_TICKET_STATUS_CHANGED',
        ticketId: ticket.id,
        organizationId: ticket.organizationId,
        metadata: { ticketNumber: ticket.ticketNumber, fromStatus: ticket.status, toStatus: next, reason: 'reply' },
      })
    }
    await recordSupportAudit(client, actor, {
      action: 'SUPPORT_TICKET_MESSAGE_CREATED',
      ticketId: ticket.id,
      organizationId: ticket.organizationId,
      metadata: { ticketNumber: ticket.ticketNumber, messageId: message.id, senderType: 'CLIENT' },
    })
    await notifyReply(client, ticket, await organizationName(client, ticket.organizationId), actor, message.id)
    return { ticketId: ticket.id, messageId: message.id }
  })
  const found = await getTicketMessage(pool, ticketId, messageId)
  if (!found) throw notFoundError('Message not found.')
  return toClientMessage(found.message, found.position, context.clientUserId)
}

export async function changeClientTicketStatus(
  pool: Pool,
  context: ClientSupportContext,
  ticketNumber: string,
  status: TicketStatus,
) {
  const actor = actorOf(context)
  await withTransaction(pool, async (client) => {
    const ticket = await lockOrThrow(client, ticketNumber, context.organizationId)
    assertClientTransition(ticket.status, status)
    await setTicketStatus(client, ticket.id, status)
    await recordSupportAudit(client, actor, {
      action: 'SUPPORT_TICKET_STATUS_CHANGED',
      ticketId: ticket.id,
      organizationId: ticket.organizationId,
      metadata: { ticketNumber: ticket.ticketNumber, fromStatus: ticket.status, toStatus: status },
    })
    await notifyStatusChanged(client, ticket, await organizationName(client, ticket.organizationId), actor, status)
  })
  return getClientTicket(pool, context, ticketNumber)
}
