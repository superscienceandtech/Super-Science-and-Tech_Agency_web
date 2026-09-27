import type { Request, Response } from 'express'
import { resolveStaffGrants } from '../auth/authorization.ts'
import type { Pool } from '../db/pool.ts'
import {
  getInboxItem,
  getPreferences,
  listInbox,
  readAllInbox,
  readInboxItem,
  updatePreferences,
} from '../notifications/inboxService.ts'
import type { NotificationOwner, PreferenceOwner } from '../notifications/notificationRepository.ts'
import type { NotificationCategory } from '../notifications/types.ts'
import { notificationListQuerySchema, preferencesSchema } from '../notifications/validation.ts'
import { requireClientOrganizationScope } from '../portal/scope.ts'
import { emptyQuerySchema } from '../portal/validation.ts'
import { unauthorizedError } from '../validation/errors.ts'
import { parseOrThrow, parseUuid, QUERY_INVALID } from '../validation/parse.ts'

/** The owner always comes from the session. No request field can name a recipient. */
function clientOwner(req: Request): NotificationOwner {
  const scope = requireClientOrganizationScope(req)
  const categories: NotificationCategory[] = req.clientGrants?.permissions.includes('portal.support.read') ? ['SUPPORT'] : []
  return { kind: 'CLIENT', clientUserId: scope.clientUserId, organizationId: scope.organizationId, categories }
}

async function staffOwner(pool: Pool, req: Request): Promise<NotificationOwner> {
  if (!req.staff) throw unauthorizedError()
  const grants = req.staffGrants ?? (await resolveStaffGrants(pool, req.staff.id))
  req.staffGrants = grants
  const categories: NotificationCategory[] = grants.permissions.includes('support.tickets.read') ? ['SUPPORT'] : []
  return { kind: 'STAFF', staffUserId: req.staff.id, organizationIds: req.staffOrganizationIds ?? [], categories }
}

function clientPreferenceOwner(req: Request): PreferenceOwner {
  if (!req.client) throw unauthorizedError()
  return { kind: 'CLIENT', clientUserId: req.client.id }
}

function staffPreferenceOwner(req: Request): PreferenceOwner {
  if (!req.staff) throw unauthorizedError()
  return { kind: 'STAFF', staffUserId: req.staff.id }
}

function inbox(pool: Pool, owner: (req: Request) => NotificationOwner | Promise<NotificationOwner>) {
  return {
    list: async (req: Request, res: Response) => {
      const resolved = await owner(req)
      const query = parseOrThrow(notificationListQuerySchema, req.query, QUERY_INVALID)
      res.json(await listInbox(pool, resolved, { unread: query.unread === 'true' }, { page: query.page, limit: query.limit }))
    },
    get: async (req: Request, res: Response) => {
      const resolved = await owner(req)
      parseOrThrow(emptyQuerySchema, req.query, QUERY_INVALID)
      res.json({ data: await getInboxItem(pool, resolved, parseUuid(req.params.id, 'id')) })
    },
    read: async (req: Request, res: Response) => {
      const resolved = await owner(req)
      parseOrThrow(emptyQuerySchema, req.body ?? {})
      res.json({ data: await readInboxItem(pool, resolved, parseUuid(req.params.id, 'id')) })
    },
    readAll: async (req: Request, res: Response) => {
      const resolved = await owner(req)
      parseOrThrow(emptyQuerySchema, req.body ?? {})
      res.json({ data: await readAllInbox(pool, resolved) })
    },
  }
}

function preferences(pool: Pool, owner: (req: Request) => PreferenceOwner) {
  return {
    get: async (req: Request, res: Response) => {
      parseOrThrow(emptyQuerySchema, req.query, QUERY_INVALID)
      res.json({ data: await getPreferences(pool, owner(req)) })
    },
    update: async (req: Request, res: Response) => {
      const input = parseOrThrow(preferencesSchema, req.body)
      res.json({ data: await updatePreferences(pool, owner(req), input.preferences) })
    },
  }
}

export function notificationController(pool: Pool) {
  return {
    client: { ...inbox(pool, clientOwner), preferences: preferences(pool, clientPreferenceOwner) },
    staff: { ...inbox(pool, (req) => staffOwner(pool, req)), preferences: preferences(pool, staffPreferenceOwner) },
  }
}
