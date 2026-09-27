import type { Pool, PoolClient } from '../db/pool.ts'
import { withTransaction } from '../db/transaction.ts'
import { nextDocumentNumber } from '../commercial/numbering.ts'
import type { PageInput } from '../repositories/crmQuery.ts'
import { conflictError, notFoundError, validationError } from '../validation/errors.ts'
import { recordSupportAudit, type SupportActor } from './audit.ts'
import { toStaffMessage, toStaffTicket } from './dtos.ts'
import { notifyAssigned, notifyReply, notifyStatusChanged, notifyTicketCreated } from './supportNotifications.ts'
import {
  getTicketInScope,
  getTicketMessage,
  insertTicket,
  insertTicketMessage,
  listEligibleStaff,
  listTicketMessages,
  listTicketsPage,
  lockTicketInScope,
  setTicketAssignee,
  setTicketCategory,
  setTicketPriority,
  setTicketStatus,
  type LockedTicket,
  type StaffTicketFilters,
  type TicketScope,
} from './ticketRepository.ts'
import { assertTicketTransition, statusAfterReply } from './transitions.ts'
import type { TicketCategory, TicketPriority, TicketStatus } from './types.ts'
import type { StaffCreateTicketInput } from './validation.ts'

export type StaffActor = Extract<SupportActor, { type: 'STAFF' }>
export type StaffSupportAccess = { canUpdate: boolean }

async function organizationName(client: PoolClient, organizationId: string): Promise<string> {
  const result = await client.query<{ name: string }>('SELECT name FROM organizations WHERE id = $1', [organizationId])
  return result.rows[0]?.name ?? ''
}

async function lockOrThrow(client: PoolClient, id: string, scope: TicketScope): Promise<LockedTicket> {
  const ticket = await lockTicketInScope(client, id, scope)
  if (!ticket) throw notFoundError('Ticket not found.')
  return ticket
}

function assertNotClosed(ticket: LockedTicket) {
  if (ticket.status === 'CLOSED') throw conflictError('Closed tickets cannot be changed.')
}

/** Staff open tickets only inside an organization they actively belong to. */
function resolveOrganization(scope: TicketScope, requested: string | undefined): string {
  if (requested) {
    if (!scope.organizationIds.includes(requested)) throw validationError('organizationId is not in your authorized scope.')
    return requested
  }
  if (scope.organizationIds.length === 1) return scope.organizationIds[0]
  if (scope.organizationIds.length === 0) {
    throw validationError('An active organization membership is required to open a support ticket.')
  }
  throw validationError('organizationId is required when you belong to more than one organization.')
}

export async function listStaffTickets(
  pool: Pool,
  scope: TicketScope,
  filters: StaffTicketFilters,
  page: PageInput,
  actor: StaffActor,
  access: StaffSupportAccess,
) {
  const result = await listTicketsPage(pool, scope, { ...filters, actorStaffUserId: actor.staffUserId }, page)
  return {
    data: result.rows.map((ticket) => toStaffTicket(ticket, access)),
    meta: { page: page.page, limit: page.limit, total: result.total },
  }
}

export async function getStaffTicket(pool: Pool, scope: TicketScope, id: string, access: StaffSupportAccess) {
  const ticket = await getTicketInScope(pool, id, scope)
  if (!ticket) throw notFoundError('Ticket not found.')
  return toStaffTicket(ticket, access)
}

export async function listStaffTicketMessages(pool: Pool, scope: TicketScope, id: string, page: PageInput) {
  const ticket = await getTicketInScope(pool, id, scope)
  if (!ticket) throw notFoundError('Ticket not found.')
  const result = await listTicketMessages(pool, ticket.id, page)
  return { data: result.rows.map(toStaffMessage), meta: { page: page.page, limit: page.limit, total: result.total } }
}

export async function createStaffTicket(
  pool: Pool,
  scope: TicketScope,
  input: StaffCreateTicketInput,
  actor: StaffActor,
  access: StaffSupportAccess,
) {
  const organizationId = resolveOrganization(scope, input.organizationId)
  const id = await withTransaction(pool, async (client) => {
    const ticketNumber = await nextDocumentNumber(client, 'SUPPORT_TICKET')
    const ticketId = await insertTicket(client, {
      organizationId,
      ticketNumber,
      subject: input.subject,
      priority: input.priority,
      category: input.category,
      creatorType: 'STAFF',
      createdByClientUserId: null,
      createdByStaffUserId: actor.staffUserId,
    })
    await insertTicketMessage(client, {
      ticketId,
      senderType: 'STAFF',
      senderClientUserId: null,
      senderStaffUserId: actor.staffUserId,
      body: input.message,
    })
    await recordSupportAudit(client, actor, {
      action: 'SUPPORT_TICKET_CREATED',
      ticketId,
      organizationId,
      metadata: { ticketNumber, creatorType: 'STAFF', category: input.category, priority: input.priority },
    })
    await notifyTicketCreated(
      client,
      { id: ticketId, organizationId, ticketNumber, subject: input.subject, assignedStaffUserId: null },
      await organizationName(client, organizationId),
      actor,
    )
    return ticketId
  })
  return getStaffTicket(pool, scope, id, access)
}

export async function replyAsStaff(pool: Pool, scope: TicketScope, id: string, body: string, actor: StaffActor) {
  const messageId = await withTransaction(pool, async (client) => {
    const ticket = await lockOrThrow(client, id, scope)
    const next = statusAfterReply(ticket.status, 'STAFF')
    const message = await insertTicketMessage(client, {
      ticketId: ticket.id,
      senderType: 'STAFF',
      senderClientUserId: null,
      senderStaffUserId: actor.staffUserId,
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
      metadata: { ticketNumber: ticket.ticketNumber, messageId: message.id, senderType: 'STAFF' },
    })
    await notifyReply(client, ticket, await organizationName(client, ticket.organizationId), actor, message.id)
    return message.id
  })
  const found = await getTicketMessage(pool, id, messageId)
  if (!found) throw notFoundError('Message not found.')
  return toStaffMessage(found.message)
}

export async function changeStaffTicketStatus(
  pool: Pool,
  scope: TicketScope,
  id: string,
  status: TicketStatus,
  actor: StaffActor,
  access: StaffSupportAccess,
) {
  await withTransaction(pool, async (client) => {
    const ticket = await lockOrThrow(client, id, scope)
    assertTicketTransition(ticket.status, status)
    await setTicketStatus(client, ticket.id, status)
    await recordSupportAudit(client, actor, {
      action: 'SUPPORT_TICKET_STATUS_CHANGED',
      ticketId: ticket.id,
      organizationId: ticket.organizationId,
      metadata: { ticketNumber: ticket.ticketNumber, fromStatus: ticket.status, toStatus: status },
    })
    await notifyStatusChanged(client, ticket, await organizationName(client, ticket.organizationId), actor, status)
  })
  return getStaffTicket(pool, scope, id, access)
}

export async function changeStaffTicketPriority(
  pool: Pool,
  scope: TicketScope,
  id: string,
  priority: TicketPriority,
  actor: StaffActor,
  access: StaffSupportAccess,
) {
  await withTransaction(pool, async (client) => {
    const ticket = await lockOrThrow(client, id, scope)
    assertNotClosed(ticket)
    if (ticket.priority === priority) return
    await setTicketPriority(client, ticket.id, priority)
    await recordSupportAudit(client, actor, {
      action: 'SUPPORT_TICKET_PRIORITY_CHANGED',
      ticketId: ticket.id,
      organizationId: ticket.organizationId,
      metadata: { ticketNumber: ticket.ticketNumber, fromPriority: ticket.priority, toPriority: priority },
    })
  })
  return getStaffTicket(pool, scope, id, access)
}

export async function changeStaffTicketCategory(
  pool: Pool,
  scope: TicketScope,
  id: string,
  category: TicketCategory,
  actor: StaffActor,
  access: StaffSupportAccess,
) {
  await withTransaction(pool, async (client) => {
    const ticket = await lockOrThrow(client, id, scope)
    assertNotClosed(ticket)
    if (ticket.category === category) return
    await setTicketCategory(client, ticket.id, category)
    await recordSupportAudit(client, actor, {
      action: 'SUPPORT_TICKET_CATEGORY_CHANGED',
      ticketId: ticket.id,
      organizationId: ticket.organizationId,
      metadata: { ticketNumber: ticket.ticketNumber, fromCategory: ticket.category, toCategory: category },
    })
  })
  return getStaffTicket(pool, scope, id, access)
}

/** Assignees must be ACTIVE, belong to the ticket's ACTIVE organization, and hold support.tickets.read. */
export async function listTicketAssignees(pool: Pool, scope: TicketScope, id: string) {
  const ticket = await getTicketInScope(pool, id, scope)
  if (!ticket) throw notFoundError('Ticket not found.')
  return listEligibleStaff(pool, { organizationId: ticket.organizationId, permission: 'support.tickets.read' })
}

export async function assignStaffTicket(
  pool: Pool,
  scope: TicketScope,
  id: string,
  assigneeId: string | null,
  actor: StaffActor,
  access: StaffSupportAccess,
) {
  await withTransaction(pool, async (client) => {
    const ticket = await lockOrThrow(client, id, scope)
    assertNotClosed(ticket)
    if (assigneeId) {
      const [candidate] = await listEligibleStaff(client, {
        organizationId: ticket.organizationId,
        permission: 'support.tickets.read',
        candidateIds: [assigneeId],
      })
      if (!candidate) {
        throw validationError("assigneeId must be an active staff member who can read support in this ticket's organization.")
      }
    }
    if (ticket.assignedStaffUserId === assigneeId) return
    await setTicketAssignee(client, ticket.id, assigneeId)
    await recordSupportAudit(client, actor, {
      action: assigneeId ? 'SUPPORT_TICKET_ASSIGNED' : 'SUPPORT_TICKET_UNASSIGNED',
      ticketId: ticket.id,
      organizationId: ticket.organizationId,
      metadata: { ticketNumber: ticket.ticketNumber, previousAssigneeId: ticket.assignedStaffUserId, assigneeId },
    })
    if (assigneeId) {
      await notifyAssigned(
        client,
        { ...ticket, assignedStaffUserId: assigneeId },
        await organizationName(client, ticket.organizationId),
        actor,
      )
    }
  })
  return getStaffTicket(pool, scope, id, access)
}
