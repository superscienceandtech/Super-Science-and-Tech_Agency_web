import { randomUUID } from 'node:crypto'
import type { PoolClient } from '../db/pool.ts'
import { createNotifications } from '../notifications/notificationService.ts'
import type { NotificationRecipient, NotificationType } from '../notifications/types.ts'
import { actorId, type SupportActor } from './audit.ts'
import { listClientParticipants, listEligibleClients, listEligibleStaff, type LockedTicket } from './ticketRepository.ts'
import type { TicketStatus } from './types.ts'

/**
 * Recipient rules for support events. Every recipient is re-checked inside the transaction:
 * ACTIVE user, membership in the ticket's ACTIVE organization, and a role that can read support.
 * The actor never notifies themselves. Titles carry the ticket number and bodies the subject only,
 * never message text, staff names (for clients), or data from another organization.
 */

type TicketRef = Pick<LockedTicket, 'id' | 'organizationId' | 'ticketNumber' | 'subject' | 'assignedStaffUserId'>

const STATUS_WORDS: Record<TicketStatus, string> = {
  NEW: 'new',
  OPEN: 'open',
  PENDING: 'waiting on you',
  RESOLVED: 'resolved',
  CLOSED: 'closed',
}

function withoutActor(recipients: NotificationRecipient[], actor: SupportActor) {
  const id = actorId(actor)
  return recipients.filter((recipient) =>
    recipient.type === 'CLIENT' ? !(actor.type === 'CLIENT' && recipient.clientUserId === id) : !(actor.type === 'STAFF' && recipient.staffUserId === id),
  )
}

const staff = (ids: string[]): NotificationRecipient[] => ids.map((staffUserId) => ({ type: 'STAFF', staffUserId }))
const clients = (ids: string[]): NotificationRecipient[] => ids.map((clientUserId) => ({ type: 'CLIENT', clientUserId }))

/** Staff who triage the organization's queue. */
async function triageStaff(client: PoolClient, organizationId: string) {
  return (await listEligibleStaff(client, { organizationId, permission: 'support.tickets.assign' })).map((row) => row.id)
}

/** The assignee if they can still see the ticket; otherwise nobody. */
async function assigneeStaff(client: PoolClient, ticket: TicketRef) {
  if (!ticket.assignedStaffUserId) return []
  const rows = await listEligibleStaff(client, {
    organizationId: ticket.organizationId,
    permission: 'support.tickets.read',
    candidateIds: [ticket.assignedStaffUserId],
  })
  return rows.map((row) => row.id)
}

/** The assignee, or the triage staff while the ticket is unassigned. */
async function responsibleStaff(client: PoolClient, ticket: TicketRef) {
  const assignee = await assigneeStaff(client, ticket)
  return assignee.length > 0 ? assignee : triageStaff(client, ticket.organizationId)
}

/** Client participants (opener and repliers); for a staff-opened ticket nobody has joined yet, so every eligible member. */
async function clientAudience(client: PoolClient, ticket: TicketRef) {
  const participants = await listClientParticipants(client, ticket.id)
  return listEligibleClients(client, {
    organizationId: ticket.organizationId,
    ...(participants.length > 0 ? { candidateIds: participants } : {}),
  })
}

async function send(
  client: PoolClient,
  ticket: TicketRef,
  actor: SupportActor,
  type: NotificationType,
  eventKey: string,
  audiences: Array<{ recipients: NotificationRecipient[]; title: string; body: string }>,
) {
  for (const audience of audiences) {
    await createNotifications(client, {
      recipients: withoutActor(audience.recipients, actor),
      organizationId: ticket.organizationId,
      type,
      title: audience.title,
      body: audience.body,
      supportTicketId: ticket.id,
      eventKey,
    })
  }
}

export async function notifyTicketCreated(client: PoolClient, ticket: TicketRef, organizationName: string, actor: SupportActor) {
  const eventKey = `SUPPORT_TICKET_CREATED:${ticket.id}`
  if (actor.type === 'CLIENT') {
    await send(client, ticket, actor, 'SUPPORT_TICKET_CREATED', eventKey, [
      {
        recipients: staff(await triageStaff(client, ticket.organizationId)),
        title: `New support ticket ${ticket.ticketNumber}`,
        body: `${organizationName}: ${ticket.subject}`,
      },
    ])
    return
  }
  await send(client, ticket, actor, 'SUPPORT_TICKET_CREATED', eventKey, [
    {
      recipients: clients(await clientAudience(client, ticket)),
      title: `Support opened ticket ${ticket.ticketNumber}`,
      body: ticket.subject,
    },
  ])
}

export async function notifyReply(
  client: PoolClient,
  ticket: TicketRef,
  organizationName: string,
  actor: SupportActor,
  messageId: string,
) {
  const eventKey = `SUPPORT_TICKET_REPLY:${messageId}`
  const title = `New reply on ${ticket.ticketNumber}`
  const staffRecipients = actor.type === 'CLIENT' ? await responsibleStaff(client, ticket) : await assigneeStaff(client, ticket)
  await send(client, ticket, actor, 'SUPPORT_TICKET_REPLY', eventKey, [
    { recipients: clients(await clientAudience(client, ticket)), title, body: ticket.subject },
    { recipients: staff(staffRecipients), title, body: `${organizationName}: ${ticket.subject}` },
  ])
}

export async function notifyAssigned(client: PoolClient, ticket: TicketRef, organizationName: string, actor: SupportActor) {
  if (!ticket.assignedStaffUserId) return
  await send(client, ticket, actor, 'SUPPORT_TICKET_ASSIGNED', `SUPPORT_TICKET_ASSIGNED:${ticket.id}:${randomUUID()}`, [
    {
      recipients: staff(await assigneeStaff(client, ticket)),
      title: `${ticket.ticketNumber} was assigned to you`,
      body: `${organizationName}: ${ticket.subject}`,
    },
  ])
}

export async function notifyStatusChanged(
  client: PoolClient,
  ticket: TicketRef,
  organizationName: string,
  actor: SupportActor,
  status: TicketStatus,
) {
  const title = `${ticket.ticketNumber} is now ${STATUS_WORDS[status]}`
  const staffTitle = `${ticket.ticketNumber} is now ${status.toLowerCase()}`
  const staffRecipients = actor.type === 'CLIENT' ? await responsibleStaff(client, ticket) : await assigneeStaff(client, ticket)
  await send(client, ticket, actor, 'SUPPORT_TICKET_STATUS_CHANGED', `SUPPORT_TICKET_STATUS_CHANGED:${ticket.id}:${randomUUID()}`, [
    { recipients: clients(await clientAudience(client, ticket)), title, body: ticket.subject },
    { recipients: staff(staffRecipients), title: staffTitle, body: `${organizationName}: ${ticket.subject}` },
  ])
}
