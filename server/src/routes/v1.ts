import { Router } from 'express'
import type { AppEnv } from '../config/env.ts'
import type { Pool } from '../db/pool.ts'
import { activityController } from '../controllers/activityController.ts'
import { authController } from '../controllers/authController.ts'
import { companyController } from '../controllers/companyController.ts'
import { contactController } from '../controllers/contactController.ts'
import { dashboardController } from '../controllers/dashboardController.ts'
import { healthController } from '../controllers/healthController.ts'
import { inquiryController } from '../controllers/inquiryController.ts'
import { leadController } from '../controllers/leadController.ts'
import { clientAuthController } from '../controllers/clientAuthController.ts'
import { clientDocumentController } from '../controllers/clientDocumentController.ts'
import { clientMessageController } from '../controllers/clientMessageController.ts'
import { clientProjectController } from '../controllers/clientProjectController.ts'
import { organizationController } from '../controllers/organizationController.ts'
import { staffController } from '../controllers/staffController.ts'
import { requireTrustedMutation } from '../auth/csrf.ts'
import { createClientLoginRateLimiter } from '../client/loginRateLimit.ts'
import { requireClientAuth } from '../client/requireClientAuth.ts'
import { requireClientPermission } from '../client/requireClientPermission.ts'
import { createLoginRateLimiter } from '../auth/loginRateLimit.ts'
import { requirePermission } from '../auth/authorization.ts'
import { requireStaffAuth } from '../auth/requireStaffAuth.ts'
import { asyncHandler } from '../http/asyncHandler.ts'
import { createRateLimiter } from '../middleware/rateLimit.ts'
import { staffGuard } from '../middleware/staffGuard.ts'
import type { PasswordResetDelivery } from '../client/passwordResetDelivery.ts'
import type { StorageProvider } from '../storage/types.ts'
import { registerClientCommercialRoutes, registerStaffCommercialRoutes } from './commercial.ts'
import { registerClientSupportRoutes, registerStaffSupportRoutes } from './support.ts'
import { registerClientAnalyticsRoutes, registerStaffAnalyticsRoutes } from './analytics.ts'

export function createV1Router(
  pool: Pool,
  env: AppEnv,
  options: {
    inquiryRateMax: number
    loginRateMax: number
    supportWriteRateMax: number
    analyticsWriteRateMax: number
    staffRoutesEnabled: boolean
    storage: StorageProvider
    passwordResetDelivery: PasswordResetDelivery
  },
) {
  const router = Router()
  const inquiries = inquiryController(pool)
  const auth = authController(pool, env)
  const leads = leadController(pool)
  const companies = companyController(pool)
  const contacts = contactController(pool)
  const activities = activityController(pool)
  const staff = staffController(pool)
  const organizations = organizationController(pool)
  const dashboard = dashboardController(pool)
  const clientAuth = clientAuthController(pool, env, options.passwordResetDelivery)
  const clientProjects = clientProjectController(pool)
  const clientDocuments = clientDocumentController(pool, options.storage, env.STORAGE_MAX_BYTES)
  const documentDownloadLimit = createRateLimiter({ windowMs: 60_000, max: 40 })
  const clientMessages = clientMessageController(pool)
  const csrf = requireTrustedMutation(env)
  const clientAuthRequired = requireClientAuth(pool, env)

  router.get('/health', asyncHandler(healthController(pool)))
  router.post(
    '/project-inquiries',
    createRateLimiter({ windowMs: 15 * 60 * 1000, max: options.inquiryRateMax }),
    asyncHandler(inquiries.create),
  )

  router.post(
    '/auth/login',
    csrf,
    createLoginRateLimiter({
      windowMs: 15 * 60 * 1000,
      maxPerIp: options.loginRateMax,
      maxPerEmail: options.loginRateMax,
    }),
    asyncHandler(auth.login),
  )
  router.post('/auth/logout', csrf, asyncHandler(auth.logout))
  router.get('/auth/me', asyncHandler(auth.me))

  router.post(
    '/client/auth/login',
    csrf,
    createClientLoginRateLimiter({
      windowMs: 15 * 60 * 1000,
      maxPerIp: options.loginRateMax,
      maxPerEmail: options.loginRateMax,
    }),
    asyncHandler(clientAuth.login),
  )
  router.post('/client/auth/logout', csrf, asyncHandler(clientAuth.logout))
  router.post(
    '/client/auth/mfa/verify',
    csrf,
    createRateLimiter({ windowMs: 15 * 60 * 1000, max: options.loginRateMax }),
    asyncHandler(clientAuth.verifyMfa),
  )
  router.post(
    '/client/auth/password-reset/request',
    csrf,
    createRateLimiter({ windowMs: 15 * 60 * 1000, max: 8 }),
    asyncHandler(clientAuth.requestPasswordReset),
  )
  router.post(
    '/client/auth/password-reset/confirm',
    csrf,
    createRateLimiter({ windowMs: 15 * 60 * 1000, max: 8 }),
    asyncHandler(clientAuth.confirmPasswordReset),
  )
  router.get('/client/auth/mfa', clientAuthRequired, asyncHandler(clientAuth.mfaStatus))
  router.post('/client/auth/mfa/setup', clientAuthRequired, csrf, asyncHandler(clientAuth.mfaSetup))
  router.post('/client/auth/mfa/enable', clientAuthRequired, csrf, asyncHandler(clientAuth.mfaEnable))
  router.post('/client/auth/mfa/disable', clientAuthRequired, csrf, asyncHandler(clientAuth.mfaDisable))
  router.get('/client/auth/me', asyncHandler(clientAuth.me))
  router.post(
    '/client/auth/organization',
    clientAuthRequired,
    csrf,
    asyncHandler(clientAuth.selectOrganization),
  )
  router.get(
    '/client/profile',
    clientAuthRequired,
    requireClientPermission('portal.profile.read'),
    asyncHandler(clientAuth.profile),
  )
  router.get(
    '/client/organizations',
    clientAuthRequired,
    requireClientPermission('portal.organizations.read'),
    asyncHandler(clientAuth.listOrganizations),
  )
  router.get(
    '/client/projects',
    clientAuthRequired,
    requireClientPermission('portal.projects.read'),
    asyncHandler(clientProjects.list),
  )
  router.get(
    '/client/projects/:id',
    clientAuthRequired,
    requireClientPermission('portal.projects.read'),
    asyncHandler(clientProjects.get),
  )
  router.get(
    '/client/projects/:id/milestones',
    clientAuthRequired,
    requireClientPermission('portal.projects.read'),
    asyncHandler(clientProjects.listMilestones),
  )
  router.get(
    '/client/documents',
    clientAuthRequired,
    requireClientPermission('portal.documents.read'),
    asyncHandler(clientDocuments.list),
  )
  router.get(
    '/client/documents/:id',
    clientAuthRequired,
    requireClientPermission('portal.documents.read'),
    asyncHandler(clientDocuments.get),
  )
  router.post(
    '/client/documents',
    clientAuthRequired,
    requireClientPermission('portal.documents.upload'),
    csrf,
    asyncHandler(clientDocuments.upload),
  )
  router.get(
    '/client/documents/:id/download',
    clientAuthRequired,
    requireClientPermission('portal.documents.read'),
    documentDownloadLimit,
    asyncHandler(clientDocuments.download),
  )
  router.get(
    '/client/messages/conversations',
    clientAuthRequired,
    requireClientPermission('portal.messages.read'),
    asyncHandler(clientMessages.listConversations),
  )
  router.get(
    '/client/messages/conversations/:id',
    clientAuthRequired,
    requireClientPermission('portal.messages.read'),
    asyncHandler(clientMessages.getConversation),
  )
  router.post(
    '/client/messages/conversations',
    clientAuthRequired,
    requireClientPermission('portal.messages.create'),
    csrf,
    asyncHandler(clientMessages.createConversation),
  )
  router.post(
    '/client/messages/conversations/:id/messages',
    clientAuthRequired,
    requireClientPermission('portal.messages.create'),
    csrf,
    asyncHandler(clientMessages.createMessage),
  )
  registerClientCommercialRoutes(router, pool, clientAuthRequired)
  registerClientSupportRoutes(router, pool, clientAuthRequired, csrf, { writeRateMax: options.supportWriteRateMax })
  registerClientAnalyticsRoutes(router, pool, clientAuthRequired)

  const staffAuth = requireStaffAuth(pool, env)
  router.use(staffGuard(options.staffRoutesEnabled))
  registerStaffCommercialRoutes(router, pool, staffAuth, csrf)
  registerStaffSupportRoutes(router, pool, staffAuth, csrf)
  registerStaffAnalyticsRoutes(router, pool, staffAuth, csrf, { writeRateMax: options.analyticsWriteRateMax })
  router.get(
    '/staff/dashboard/summary',
    staffAuth,
    requirePermission(pool, 'crm.leads.read'),
    asyncHandler(dashboard.summary),
  )
  router.get('/staff/organizations', staffAuth, asyncHandler(staff.myOrganizations))
  router.get('/leads', staffAuth, requirePermission(pool, 'crm.leads.read'), asyncHandler(leads.list))
  router.get('/leads/:id', staffAuth, requirePermission(pool, 'crm.leads.read'), asyncHandler(leads.get))
  router.post('/leads', staffAuth, requirePermission(pool, 'crm.leads.create'), csrf, asyncHandler(leads.create))
  router.patch(
    '/leads/:id',
    staffAuth,
    requirePermission(pool, 'crm.leads.update'),
    csrf,
    asyncHandler(leads.patch),
  )
  router.get(
    '/leads/:id/assignees',
    staffAuth,
    requirePermission(pool, 'crm.leads.assign'),
    asyncHandler(leads.assignees),
  )
  router.patch(
    '/leads/:id/assignment',
    staffAuth,
    requirePermission(pool, 'crm.leads.assign'),
    csrf,
    asyncHandler(leads.assign),
  )
  router.get('/companies', staffAuth, requirePermission(pool, 'crm.companies.read'), asyncHandler(companies.list))
  router.get('/companies/:id', staffAuth, requirePermission(pool, 'crm.companies.read'), asyncHandler(companies.get))
  router.post(
    '/companies',
    staffAuth,
    requirePermission(pool, 'crm.companies.create'),
    csrf,
    asyncHandler(companies.create),
  )
  router.get('/contacts', staffAuth, requirePermission(pool, 'crm.contacts.read'), asyncHandler(contacts.list))
  router.get('/contacts/:id', staffAuth, requirePermission(pool, 'crm.contacts.read'), asyncHandler(contacts.get))
  router.get('/activities', staffAuth, requirePermission(pool, 'crm.activities.read'), asyncHandler(activities.feed))
  router.post(
    '/contacts',
    staffAuth,
    requirePermission(pool, 'crm.contacts.create'),
    csrf,
    asyncHandler(contacts.create),
  )
  router.get(
    '/leads/:id/activities',
    staffAuth,
    requirePermission(pool, 'crm.activities.read'),
    asyncHandler(activities.list),
  )
  router.post(
    '/leads/:id/activities',
    staffAuth,
    requirePermission(pool, 'crm.activities.create'),
    csrf,
    asyncHandler(activities.create),
  )
  router.get('/staff/users', staffAuth, requirePermission(pool, 'staff.users.read'), asyncHandler(staff.list))
  router.get('/staff/users/:id', staffAuth, requirePermission(pool, 'staff.users.read'), asyncHandler(staff.get))
  router.patch(
    '/staff/users/:id/status',
    staffAuth,
    requirePermission(pool, 'staff.users.manage'),
    csrf,
    asyncHandler(staff.patchStatus),
  )
  router.delete(
    '/staff/users/:id/roles/:roleKey',
    staffAuth,
    requirePermission(pool, 'staff.users.manage'),
    csrf,
    asyncHandler(staff.removeRole),
  )
  router.post(
    '/staff/role-assignments',
    staffAuth,
    requirePermission(pool, 'staff.users.manage'),
    csrf,
    asyncHandler(staff.assignRole),
  )
  router.get(
    '/organizations',
    staffAuth,
    requirePermission(pool, 'staff.users.manage'),
    asyncHandler(organizations.list),
  )
  router.post(
    '/organizations',
    staffAuth,
    requirePermission(pool, 'staff.users.manage'),
    csrf,
    asyncHandler(organizations.create),
  )
  router.patch(
    '/organizations/:id/timezone',
    staffAuth,
    requirePermission(pool, 'staff.users.manage'),
    csrf,
    asyncHandler(organizations.setTimezone),
  )
  router.post(
    '/staff/users/:id/organizations',
    staffAuth,
    requirePermission(pool, 'staff.users.manage'),
    csrf,
    asyncHandler(organizations.assignMember),
  )
  router.delete(
    '/staff/users/:id/organizations/:organizationId',
    staffAuth,
    requirePermission(pool, 'staff.users.manage'),
    csrf,
    asyncHandler(organizations.removeMember),
  )
  return router
}
