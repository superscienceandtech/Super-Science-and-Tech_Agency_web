import type { RequestHandler, Router } from 'express'
import { requirePermission } from '../auth/authorization.ts'
import { requireClientPermission } from '../client/requireClientPermission.ts'
import { clientSupportController } from '../controllers/clientSupportController.ts'
import { notificationController } from '../controllers/notificationController.ts'
import { supportController } from '../controllers/supportController.ts'
import type { Pool } from '../db/pool.ts'
import { asyncHandler } from '../http/asyncHandler.ts'
import { createRateLimiter } from '../middleware/rateLimit.ts'

/** Client routes are registered before the staff guard, like the other portal routes. */
export function registerClientSupportRoutes(
  router: Router,
  pool: Pool,
  clientAuth: RequestHandler,
  csrf: RequestHandler,
  options: { writeRateMax: number },
) {
  const support = clientSupportController(pool)
  const notifications = notificationController(pool).client
  const writeLimit = createRateLimiter({ windowMs: 15 * 60 * 1000, max: options.writeRateMax })
  const base = '/client/support/tickets'

  router.get(base, clientAuth, requireClientPermission('portal.support.read'), asyncHandler(support.list))
  router.post(base, clientAuth, requireClientPermission('portal.support.create'), csrf, writeLimit, asyncHandler(support.create))
  router.get(`${base}/:number`, clientAuth, requireClientPermission('portal.support.read'), asyncHandler(support.get))
  router.get(`${base}/:number/messages`, clientAuth, requireClientPermission('portal.support.read'), asyncHandler(support.messages))
  router.post(
    `${base}/:number/messages`,
    clientAuth,
    requireClientPermission('portal.support.reply'),
    csrf,
    writeLimit,
    asyncHandler(support.reply),
  )
  router.patch(`${base}/:number/status`, clientAuth, requireClientPermission('portal.support.update'), csrf, asyncHandler(support.status))

  router.get('/client/notifications', clientAuth, asyncHandler(notifications.list))
  router.post('/client/notifications/read-all', clientAuth, csrf, asyncHandler(notifications.readAll))
  router.get('/client/notifications/:id', clientAuth, asyncHandler(notifications.get))
  router.post('/client/notifications/:id/read', clientAuth, csrf, asyncHandler(notifications.read))
  router.get('/client/notification-preferences', clientAuth, asyncHandler(notifications.preferences.get))
  router.patch('/client/notification-preferences', clientAuth, csrf, asyncHandler(notifications.preferences.update))
}

export function registerStaffSupportRoutes(router: Router, pool: Pool, staffAuth: RequestHandler, csrf: RequestHandler) {
  const support = supportController(pool)
  const notifications = notificationController(pool).staff
  const can = (permission: Parameters<typeof requirePermission>[1]) => requirePermission(pool, permission)
  const base = '/staff/support/tickets'

  router.get(base, staffAuth, can('support.tickets.read'), asyncHandler(support.list))
  router.post(base, staffAuth, can('support.tickets.create'), csrf, asyncHandler(support.create))
  router.get(`${base}/:id`, staffAuth, can('support.tickets.read'), asyncHandler(support.get))
  router.get(`${base}/:id/messages`, staffAuth, can('support.tickets.read'), asyncHandler(support.messages))
  router.post(`${base}/:id/messages`, staffAuth, can('support.tickets.reply'), csrf, asyncHandler(support.reply))
  router.patch(`${base}/:id/status`, staffAuth, can('support.tickets.update'), csrf, asyncHandler(support.status))
  router.patch(`${base}/:id/priority`, staffAuth, can('support.tickets.update'), csrf, asyncHandler(support.priority))
  router.patch(`${base}/:id/category`, staffAuth, can('support.tickets.update'), csrf, asyncHandler(support.category))
  router.get(`${base}/:id/assignees`, staffAuth, can('support.tickets.assign'), asyncHandler(support.assignees))
  router.patch(`${base}/:id/assignment`, staffAuth, can('support.tickets.assign'), csrf, asyncHandler(support.assign))

  router.get('/staff/notifications', staffAuth, asyncHandler(notifications.list))
  router.post('/staff/notifications/read-all', staffAuth, csrf, asyncHandler(notifications.readAll))
  router.get('/staff/notifications/:id', staffAuth, asyncHandler(notifications.get))
  router.post('/staff/notifications/:id/read', staffAuth, csrf, asyncHandler(notifications.read))
  router.get('/staff/notification-preferences', staffAuth, asyncHandler(notifications.preferences.get))
  router.patch('/staff/notification-preferences', staffAuth, csrf, asyncHandler(notifications.preferences.update))
}
