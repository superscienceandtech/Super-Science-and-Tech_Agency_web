import type { Request, Response } from 'express'
import type { Pool } from '../db/pool.ts'
import { requireClientOrganizationScope } from '../portal/scope.ts'
import { emptyQuerySchema } from '../portal/validation.ts'
import {
  changeClientTicketStatus,
  createClientTicket,
  getClientTicket,
  listClientTicketMessages,
  listClientTickets,
  parseTicketNumber,
  replyAsClient,
  type ClientSupportContext,
} from '../support/clientTicketService.ts'
import {
  clientCreateTicketSchema,
  clientTicketListQuerySchema,
  messageListQuerySchema,
  replySchema,
  statusSchema,
} from '../support/validation.ts'
import { parseOrThrow, QUERY_INVALID } from '../validation/parse.ts'

function context(req: Request): ClientSupportContext {
  const scope = requireClientOrganizationScope(req)
  return {
    organizationId: scope.organizationId,
    clientUserId: scope.clientUserId,
    requestId: req.requestId,
    canUpdate: req.clientGrants?.permissions.includes('portal.support.update') ?? false,
  }
}

export function clientSupportController(pool: Pool) {
  return {
    list: async (req: Request, res: Response) => {
      const { page, limit, ...filters } = parseOrThrow(clientTicketListQuerySchema, req.query, QUERY_INVALID)
      res.json(await listClientTickets(pool, context(req), filters, { page, limit }))
    },
    get: async (req: Request, res: Response) => {
      const ctx = context(req)
      parseOrThrow(emptyQuerySchema, req.query, QUERY_INVALID)
      res.json({ data: await getClientTicket(pool, ctx, parseTicketNumber(req.params.number)) })
    },
    create: async (req: Request, res: Response) => {
      const ctx = context(req)
      const input = parseOrThrow(clientCreateTicketSchema, req.body)
      res.status(201).json({ data: await createClientTicket(pool, ctx, input) })
    },
    messages: async (req: Request, res: Response) => {
      const ctx = context(req)
      const number = parseTicketNumber(req.params.number)
      const query = parseOrThrow(messageListQuerySchema, req.query, QUERY_INVALID)
      res.json(await listClientTicketMessages(pool, ctx, number, query))
    },
    reply: async (req: Request, res: Response) => {
      const ctx = context(req)
      const number = parseTicketNumber(req.params.number)
      const input = parseOrThrow(replySchema, req.body)
      res.status(201).json({ data: await replyAsClient(pool, ctx, number, input.body) })
    },
    status: async (req: Request, res: Response) => {
      const ctx = context(req)
      const number = parseTicketNumber(req.params.number)
      const input = parseOrThrow(statusSchema, req.body)
      res.json({ data: await changeClientTicketStatus(pool, ctx, number, input.status) })
    },
  }
}
