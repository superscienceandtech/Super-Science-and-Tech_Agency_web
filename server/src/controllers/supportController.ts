import type { Request, Response } from 'express'
import type { Pool } from '../db/pool.ts'
import {
  assignStaffTicket,
  changeStaffTicketCategory,
  changeStaffTicketPriority,
  changeStaffTicketStatus,
  createStaffTicket,
  getStaffTicket,
  listStaffTicketMessages,
  listStaffTickets,
  listTicketAssignees,
  replyAsStaff,
  type StaffActor,
  type StaffSupportAccess,
} from '../support/staffTicketService.ts'
import type { TicketScope } from '../support/ticketRepository.ts'
import {
  assignmentSchema,
  categorySchema,
  messageListQuerySchema,
  prioritySchema,
  replySchema,
  staffCreateTicketSchema,
  staffTicketListQuerySchema,
  statusSchema,
} from '../support/validation.ts'
import { emptyQuerySchema } from '../portal/validation.ts'
import { forbiddenError, unauthorizedError } from '../validation/errors.ts'
import { parseOrThrow, parseUuid, QUERY_INVALID } from '../validation/parse.ts'

/** Staff support is limited to organizations with an ACTIVE membership in an ACTIVE organization. */
function scope(req: Request): TicketScope {
  return { organizationIds: req.staffOrganizationIds ?? [] }
}

function actor(req: Request): StaffActor {
  if (!req.staff) throw unauthorizedError()
  return { type: 'STAFF', staffUserId: req.staff.id, requestId: req.requestId }
}

function access(req: Request): StaffSupportAccess {
  if (!req.staffGrants) throw forbiddenError()
  return { canUpdate: req.staffGrants.permissions.includes('support.tickets.update') }
}

export function supportController(pool: Pool) {
  return {
    list: async (req: Request, res: Response) => {
      const { page, limit, ...filters } = parseOrThrow(staffTicketListQuerySchema, req.query, QUERY_INVALID)
      res.json(await listStaffTickets(pool, scope(req), filters, { page, limit }, actor(req), access(req)))
    },
    get: async (req: Request, res: Response) => {
      parseOrThrow(emptyQuerySchema, req.query, QUERY_INVALID)
      res.json({ data: await getStaffTicket(pool, scope(req), parseUuid(req.params.id, 'id'), access(req)) })
    },
    create: async (req: Request, res: Response) => {
      const input = parseOrThrow(staffCreateTicketSchema, req.body)
      res.status(201).json({ data: await createStaffTicket(pool, scope(req), input, actor(req), access(req)) })
    },
    messages: async (req: Request, res: Response) => {
      const id = parseUuid(req.params.id, 'id')
      const query = parseOrThrow(messageListQuerySchema, req.query, QUERY_INVALID)
      res.json(await listStaffTicketMessages(pool, scope(req), id, query))
    },
    reply: async (req: Request, res: Response) => {
      const id = parseUuid(req.params.id, 'id')
      const input = parseOrThrow(replySchema, req.body)
      res.status(201).json({ data: await replyAsStaff(pool, scope(req), id, input.body, actor(req)) })
    },
    status: async (req: Request, res: Response) => {
      const id = parseUuid(req.params.id, 'id')
      const input = parseOrThrow(statusSchema, req.body)
      res.json({ data: await changeStaffTicketStatus(pool, scope(req), id, input.status, actor(req), access(req)) })
    },
    priority: async (req: Request, res: Response) => {
      const id = parseUuid(req.params.id, 'id')
      const input = parseOrThrow(prioritySchema, req.body)
      res.json({ data: await changeStaffTicketPriority(pool, scope(req), id, input.priority, actor(req), access(req)) })
    },
    category: async (req: Request, res: Response) => {
      const id = parseUuid(req.params.id, 'id')
      const input = parseOrThrow(categorySchema, req.body)
      res.json({ data: await changeStaffTicketCategory(pool, scope(req), id, input.category, actor(req), access(req)) })
    },
    assignees: async (req: Request, res: Response) => {
      const id = parseUuid(req.params.id, 'id')
      parseOrThrow(emptyQuerySchema, req.query, QUERY_INVALID)
      res.json({ data: await listTicketAssignees(pool, scope(req), id) })
    },
    assign: async (req: Request, res: Response) => {
      const id = parseUuid(req.params.id, 'id')
      const input = parseOrThrow(assignmentSchema, req.body)
      res.json({ data: await assignStaffTicket(pool, scope(req), id, input.assigneeId, actor(req), access(req)) })
    },
  }
}
