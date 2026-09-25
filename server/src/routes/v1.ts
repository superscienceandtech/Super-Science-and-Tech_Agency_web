import { Router } from 'express'
import type { Pool } from '../db/pool.ts'
import { activityController } from '../controllers/activityController.ts'
import { companyController } from '../controllers/companyController.ts'
import { contactController } from '../controllers/contactController.ts'
import { healthController } from '../controllers/healthController.ts'
import { inquiryController } from '../controllers/inquiryController.ts'
import { leadController } from '../controllers/leadController.ts'
import { asyncHandler } from '../http/asyncHandler.ts'
import { createRateLimiter } from '../middleware/rateLimit.ts'
import { staffGuard } from '../middleware/staffGuard.ts'

export function createV1Router(pool: Pool, options: { inquiryRateMax: number; staffRoutesEnabled: boolean }) {
  const router = Router()
  const inquiries = inquiryController(pool)
  const leads = leadController(pool)
  const companies = companyController(pool)
  const contacts = contactController(pool)
  const activities = activityController(pool)

  router.get('/health', asyncHandler(healthController(pool)))
  router.post(
    '/project-inquiries',
    createRateLimiter({ windowMs: 15 * 60 * 1000, max: options.inquiryRateMax }),
    asyncHandler(inquiries.create),
  )

  router.use(staffGuard(options.staffRoutesEnabled))
  router.get('/leads', asyncHandler(leads.list))
  router.get('/leads/:id', asyncHandler(leads.get))
  router.post('/leads', asyncHandler(leads.create))
  router.patch('/leads/:id', asyncHandler(leads.patch))
  router.get('/companies', asyncHandler(companies.list))
  router.post('/companies', asyncHandler(companies.create))
  router.get('/contacts', asyncHandler(contacts.list))
  router.post('/contacts', asyncHandler(contacts.create))
  router.get('/leads/:id/activities', asyncHandler(activities.list))
  router.post('/leads/:id/activities', asyncHandler(activities.create))
  return router
}
