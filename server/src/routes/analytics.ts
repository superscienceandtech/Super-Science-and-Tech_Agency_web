import type { RequestHandler, Router } from 'express'
import { requireAnyPermission, requirePermission } from '../auth/authorization.ts'
import { requireClientPermission } from '../client/requireClientPermission.ts'
import { analyticsController } from '../controllers/analyticsController.ts'
import type { Pool } from '../db/pool.ts'
import { asyncHandler } from '../http/asyncHandler.ts'
import { createRateLimiter } from '../middleware/rateLimit.ts'

/** Analytics is read-only: every route is GET, and none of them writes business records. */
export function registerClientAnalyticsRoutes(router: Router, pool: Pool, clientAuth: RequestHandler) {
  const analytics = analyticsController(pool)
  router.get(
    '/client/analytics/summary',
    clientAuth,
    requireClientPermission('portal.analytics.read'),
    asyncHandler(analytics.client.summary),
  )
}

export function registerStaffAnalyticsRoutes(router: Router, pool: Pool, staffAuth: RequestHandler) {
  const analytics = analyticsController(pool)
  const can = (permission: Parameters<typeof requirePermission>[1]) => requirePermission(pool, permission)
  const anyAnalytics = requireAnyPermission(pool, [
    'analytics.dashboard.read',
    'analytics.crm.read',
    'analytics.projects.read',
    'analytics.support.read',
    'analytics.commercial.read',
  ])
  const exportLimit = createRateLimiter({ windowMs: 60_000, max: 30 })
  const base = '/staff/analytics'

  router.get(`${base}/dashboard`, staffAuth, can('analytics.dashboard.read'), asyncHandler(analytics.dashboard))
  router.get(`${base}/crm`, staffAuth, can('analytics.crm.read'), asyncHandler(analytics.crm))
  router.get(`${base}/projects`, staffAuth, can('analytics.projects.read'), asyncHandler(analytics.projects))
  router.get(`${base}/support`, staffAuth, can('analytics.support.read'), asyncHandler(analytics.support))
  router.get(`${base}/commercial`, staffAuth, can('analytics.commercial.read'), asyncHandler(analytics.commercial))
  router.get(`${base}/reports/:report`, staffAuth, anyAnalytics, asyncHandler(analytics.report))
  router.get(`${base}/reports/:report/export.csv`, staffAuth, anyAnalytics, exportLimit, asyncHandler(analytics.exportCsv))
}
