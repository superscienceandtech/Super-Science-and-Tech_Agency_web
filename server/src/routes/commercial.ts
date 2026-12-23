import type { RequestHandler, Router } from 'express'
import { requireAnyPermission, requirePermission } from '../auth/authorization.ts'
import { requireClientPermission } from '../client/requireClientPermission.ts'
import { clientCommercialController } from '../controllers/clientCommercialController.ts'
import { commercialController } from '../controllers/commercialController.ts'
import type { Pool } from '../db/pool.ts'
import { asyncHandler } from '../http/asyncHandler.ts'

/** Read-only client routes. Registered before the staff guard, like the other portal routes. */
export function registerClientCommercialRoutes(router: Router, pool: Pool, clientAuth: RequestHandler) {
  const client = clientCommercialController(pool)
  router.get('/client/commercial/summary', clientAuth, requireClientPermission('portal.commercial.read'), asyncHandler(client.summary))
  router.get('/client/proposals', clientAuth, requireClientPermission('portal.proposals.read'), asyncHandler(client.listProposals))
  router.get('/client/proposals/:number', clientAuth, requireClientPermission('portal.proposals.read'), asyncHandler(client.getProposal))
  router.get('/client/contracts', clientAuth, requireClientPermission('portal.contracts.read'), asyncHandler(client.listContracts))
  router.get('/client/contracts/:number', clientAuth, requireClientPermission('portal.contracts.read'), asyncHandler(client.getContract))
  router.get('/client/invoices', clientAuth, requireClientPermission('portal.invoices.read'), asyncHandler(client.listInvoices))
  router.get('/client/invoices/:number', clientAuth, requireClientPermission('portal.invoices.read'), asyncHandler(client.getInvoice))
  router.get('/client/payments', clientAuth, requireClientPermission('portal.payments.read'), asyncHandler(client.listPayments))
  router.get('/client/payments/:number', clientAuth, requireClientPermission('portal.payments.read'), asyncHandler(client.getPayment))
}

export function registerStaffCommercialRoutes(
  router: Router,
  pool: Pool,
  staffAuth: RequestHandler,
  csrf: RequestHandler,
) {
  const c = commercialController(pool)
  const can = (permission: Parameters<typeof requirePermission>[1]) => requirePermission(pool, permission)
  const base = '/commercial'

  router.get(
    `${base}/summary`,
    staffAuth,
    requireAnyPermission(pool, [
      'commercial.accounts.read',
      'commercial.proposals.read',
      'commercial.contracts.read',
      'commercial.invoices.read',
      'commercial.payments.read',
    ]),
    asyncHandler(c.summary),
  )

  router.get(`${base}/accounts`, staffAuth, can('commercial.accounts.read'), asyncHandler(c.listAccounts))
  router.post(`${base}/accounts`, staffAuth, can('commercial.accounts.create'), csrf, asyncHandler(c.createAccount))
  router.get(`${base}/accounts/:id`, staffAuth, can('commercial.accounts.read'), asyncHandler(c.getAccount))
  router.patch(`${base}/accounts/:id`, staffAuth, can('commercial.accounts.update'), csrf, asyncHandler(c.updateAccount))

  router.get(`${base}/proposals`, staffAuth, can('commercial.proposals.read'), asyncHandler(c.listProposals))
  router.post(`${base}/proposals`, staffAuth, can('commercial.proposals.create'), csrf, asyncHandler(c.createProposal))
  router.get(`${base}/proposals/:id`, staffAuth, can('commercial.proposals.read'), asyncHandler(c.getProposal))
  router.patch(`${base}/proposals/:id`, staffAuth, can('commercial.proposals.update'), csrf, asyncHandler(c.updateProposal))
  // SENT needs commercial.proposals.send; every other outcome needs commercial.proposals.update.
  router.post(
    `${base}/proposals/:id/status`,
    staffAuth,
    requireAnyPermission(pool, ['commercial.proposals.send', 'commercial.proposals.update']),
    csrf,
    asyncHandler(c.proposalStatus),
  )

  router.get(`${base}/contracts`, staffAuth, can('commercial.contracts.read'), asyncHandler(c.listContracts))
  router.post(`${base}/contracts`, staffAuth, can('commercial.contracts.create'), csrf, asyncHandler(c.createContract))
  router.get(`${base}/contracts/:id`, staffAuth, can('commercial.contracts.read'), asyncHandler(c.getContract))
  router.patch(`${base}/contracts/:id`, staffAuth, can('commercial.contracts.update'), csrf, asyncHandler(c.updateContract))
  router.post(`${base}/contracts/:id/status`, staffAuth, can('commercial.contracts.update'), csrf, asyncHandler(c.contractStatus))

  router.get(`${base}/invoices`, staffAuth, can('commercial.invoices.read'), asyncHandler(c.listInvoices))
  router.post(`${base}/invoices`, staffAuth, can('commercial.invoices.create'), csrf, asyncHandler(c.createInvoice))
  router.get(`${base}/invoices/:id`, staffAuth, can('commercial.invoices.read'), asyncHandler(c.getInvoice))
  router.patch(`${base}/invoices/:id`, staffAuth, can('commercial.invoices.update'), csrf, asyncHandler(c.updateInvoice))
  router.post(`${base}/invoices/:id/issue`, staffAuth, can('commercial.invoices.issue'), csrf, asyncHandler(c.issueInvoice))
  router.post(`${base}/invoices/:id/status`, staffAuth, can('commercial.invoices.update'), csrf, asyncHandler(c.invoiceStatus))

  router.get(`${base}/payments`, staffAuth, can('commercial.payments.read'), asyncHandler(c.listPayments))
  router.post(`${base}/payments`, staffAuth, can('commercial.payments.create'), csrf, asyncHandler(c.createPayment))
  router.get(`${base}/payments/:id`, staffAuth, can('commercial.payments.read'), asyncHandler(c.getPayment))
  // Recording a payment outcome is part of recording payments; there is no payment edit or delete.
  router.post(`${base}/payments/:id/status`, staffAuth, can('commercial.payments.create'), csrf, asyncHandler(c.paymentStatus))
}
