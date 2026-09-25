import type { Request, Response } from 'express'
import type { Pool } from '../db/pool.ts'
import {
  createClientConversation,
  createClientMessage,
  getClientConversation,
  listClientConversations,
} from '../portal/messageService.ts'
import { requireClientOrganizationScope } from '../portal/scope.ts'
import { createConversationSchema, createMessageSchema, portalListQuerySchema } from '../portal/validation.ts'
import { parseOrThrow, parseUuid } from '../validation/parse.ts'

export function clientMessageController(pool: Pool) {
  return {
    listConversations: async (req: Request, res: Response) => {
      const scope = requireClientOrganizationScope(req)
      const query = parseOrThrow(portalListQuerySchema, req.query)
      res.json(await listClientConversations(pool, scope.organizationId, query))
    },
    getConversation: async (req: Request, res: Response) => {
      const scope = requireClientOrganizationScope(req)
      const id = parseUuid(req.params.id, 'id')
      const query = parseOrThrow(portalListQuerySchema, req.query)
      res.json(await getClientConversation(pool, scope.organizationId, id, query))
    },
    createConversation: async (req: Request, res: Response) => {
      const scope = requireClientOrganizationScope(req)
      const input = parseOrThrow(createConversationSchema, req.body)
      res.status(201).json({
        data: await createClientConversation(pool, scope.organizationId, input.subject, {
          clientUserId: scope.clientUserId,
          requestId: req.requestId,
        }),
      })
    },
    createMessage: async (req: Request, res: Response) => {
      const scope = requireClientOrganizationScope(req)
      const conversationId = parseUuid(req.params.id, 'id')
      const input = parseOrThrow(createMessageSchema, req.body)
      res.status(201).json({
        data: await createClientMessage(pool, {
          organizationId: scope.organizationId,
          conversationId,
          clientUserId: scope.clientUserId,
          body: input.body,
          requestId: req.requestId,
        }),
      })
    },
  }
}
