import type { RequestHandler, Router } from 'express'
import { requireAnyPermission, requirePermission } from '../auth/authorization.ts'
import { requireClientPermission } from '../client/requireClientPermission.ts'
import { analyticsController } from '../controllers/analyticsController.ts'
import { slaPolicyController } from '../controllers/slaPolicyController.ts'
import type { Pool } from '../db/pool.ts'
import { asyncHandler } from '../http/asyncHandler.ts'
import { createRateLimiter } from '../middleware/rateLimit.ts'

/**
 * Analytics reads never write business records. The only writes here are staff-owned configuration
 * (saved reports, schedules, SLA policies), each behind CSRF protection and its own permission.
 */
export function registerClientAnalyticsRoutes(router: Router, pool: Pool, clientAuth: RequestHandler) {
  const analytics = analyticsController(pool)
  router.get(
    '/client/analytics/summary',
    clientAuth,
    requireClientPermission('portal.analytics.read'),
    asyncHandler(analytics.client.summary),
  )
}

export function registerStaffAnalyticsRoutes(
  router: Router,
  pool: Pool,
  staffAuth: RequestHandler,
  csrf: RequestHandler,
  options: { writeRateMax: number },
) {
  const analytics = analyticsController(pool)
  const sla = slaPolicyController(pool)
  const can = (permission: Parameters<typeof requirePermission>[1]) => requirePermission(pool, permission)
  const anyAnalytics = requireAnyPermission(pool, [
    'analytics.dashboard.read',
    'analytics.crm.read',
    'analytics.projects.read',
    'analytics.support.read',
    'analytics.commercial.read',
    'analytics.staff.read',
  ])
  const exportLimit = createRateLimiter({ windowMs: 60_000, max: 30 })
  const writeLimit = createRateLimiter({ windowMs: 60_000, max: options.writeRateMax })
  const base = '/staff/analytics'

  router.get(`${base}/dashboard`, staffAuth, can('analytics.dashboard.read'), asyncHandler(analytics.dashboard))
  router.get(`${base}/crm`, staffAuth, can('analytics.crm.read'), asyncHandler(analytics.crm))
  router.get(`${base}/projects`, staffAuth, can('analytics.projects.read'), asyncHandler(analytics.projects))
  router.get(`${base}/support`, staffAuth, can('analytics.support.read'), asyncHandler(analytics.support))
  router.get(`${base}/commercial`, staffAuth, can('analytics.commercial.read'), asyncHandler(analytics.commercial))
  router.get(`${base}/staff`, staffAuth, can('analytics.staff.read'), asyncHandler(analytics.staff))
  router.get(`${base}/reports/:report`, staffAuth, anyAnalytics, asyncHandler(analytics.report))
  router.get(`${base}/reports/:report/export.csv`, staffAuth, anyAnalytics, exportLimit, asyncHandler(analytics.exportCsv))
  router.get(`${base}/reports/:report/export.pdf`, staffAuth, anyAnalytics, exportLimit, asyncHandler(analytics.exportPdf))

  router.get(`${base}/saved-reports`, staffAuth, anyAnalytics, asyncHandler(analytics.saved.list))
  router.post(`${base}/saved-reports`, staffAuth, anyAnalytics, csrf, writeLimit, asyncHandler(analytics.saved.create))
  router.delete(`${base}/saved-reports/:id`, staffAuth, anyAnalytics, csrf, writeLimit, asyncHandler(analytics.saved.remove))
  router.put(`${base}/saved-reports/:id/schedule`, staffAuth, anyAnalytics, csrf, writeLimit, asyncHandler(analytics.saved.saveSchedule))
  router.delete(
    `${base}/saved-reports/:id/schedule`,
    staffAuth,
    anyAnalytics,
    csrf,
    writeLimit,
    asyncHandler(analytics.saved.removeSchedule),
  )
  router.get(`${base}/saved-reports/:id/runs`, staffAuth, anyAnalytics, asyncHandler(analytics.saved.runs))
  router.get(`${base}/report-runs/:id/export.csv`, staffAuth, anyAnalytics, exportLimit, asyncHandler(analytics.saved.exportRunCsv))
  router.get(`${base}/report-runs/:id/export.pdf`, staffAuth, anyAnalytics, exportLimit, asyncHandler(analytics.saved.exportRunPdf))

  router.get('/staff/support/sla-policy', staffAuth, can('support.tickets.read'), asyncHandler(sla.get))
  router.put('/staff/support/sla-policy', staffAuth, can('support.sla.manage'), csrf, writeLimit, asyncHandler(sla.save))
}
