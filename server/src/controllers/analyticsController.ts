import type { Request, Response } from 'express'
import { getClientAnalytics } from '../analytics/clientAnalytics.ts'
import { getCommercialAnalytics } from '../analytics/commercialAnalytics.ts'
import { getCrmAnalytics } from '../analytics/crmAnalytics.ts'
import { toCsv } from '../analytics/csv.ts'
import { getDashboardAnalytics } from '../analytics/dashboardService.ts'
import { rangeView, resolveRange } from '../analytics/dateRange.ts'
import { getProjectAnalytics } from '../analytics/projectAnalytics.ts'
import { buildReport, canReadReport } from '../analytics/reports.ts'
import { describeScope, staffAnalyticsScope, type AnalyticsScope } from '../analytics/scope.ts'
import { getSupportAnalytics } from '../analytics/supportAnalytics.ts'
import { clientAnalyticsQuerySchema, isReportKey, staffAnalyticsQuerySchema, type ReportKey } from '../analytics/validation.ts'
import { recordStaffAudit } from '../audit/staffAudit.ts'
import type { StaffGrants } from '../auth/authorizationRepository.ts'
import type { Permission } from '../auth/permissions.ts'
import type { Pool } from '../db/pool.ts'
import { log } from '../logging/logger.ts'
import { requireClientOrganizationScope } from '../portal/scope.ts'
import { forbiddenError, notFoundError } from '../validation/errors.ts'
import { parseOrThrow, QUERY_INVALID } from '../validation/parse.ts'
import { staffActor } from './actor.ts'

/** Route middleware has already checked the analytics permission and loaded the grants. */
function grantsOf(req: Request): StaffGrants {
  if (!req.staffGrants) throw forbiddenError()
  return req.staffGrants
}

function requireAll(req: Request, permissions: readonly Permission[]): StaffGrants {
  const grants = grantsOf(req)
  const missing = permissions.filter((permission) => !grants.permissions.includes(permission))
  if (missing.length > 0) {
    log('info', 'AUTHORIZATION_DENIED', { requestId: req.requestId, staffUserId: req.staff?.id, permission: missing.join('&') })
    throw forbiddenError()
  }
  return grants
}

/** Parses the query, resolves the period on the server, and checks the organization before any query runs. */
function staffContext(req: Request) {
  const query = parseOrThrow(staffAnalyticsQuerySchema, req.query, QUERY_INVALID)
  const range = resolveRange(query)
  const scope = staffAnalyticsScope(req.staffOrganizationIds, query.organizationId)
  return { range, scope, staffUserId: staffActor(req).staffUserId }
}

async function envelope(pool: Pool, context: { range: ReturnType<typeof resolveRange>; scope: AnalyticsScope }, body: object) {
  return { data: { range: rangeView(context.range), scope: await describeScope(pool, context.scope), ...body } }
}

function reportKey(req: Request): ReportKey {
  const key = req.params.report
  if (!isReportKey(key)) throw notFoundError('Report not found.')
  return key
}

export function analyticsController(pool: Pool) {
  return {
    dashboard: async (req: Request, res: Response) => {
      const grants = grantsOf(req)
      const context = staffContext(req)
      const data = await getDashboardAnalytics(pool, { ...context, grants })
      res.json(await envelope(pool, context, data))
    },
    crm: async (req: Request, res: Response) => {
      const grants = requireAll(req, ['analytics.crm.read', 'crm.leads.read'])
      const context = staffContext(req)
      res.json(await envelope(pool, context, await getCrmAnalytics(pool, { ...context, grants })))
    },
    projects: async (req: Request, res: Response) => {
      requireAll(req, ['analytics.projects.read'])
      const context = staffContext(req)
      res.json(await envelope(pool, context, await getProjectAnalytics(pool, context.scope, context.range)))
    },
    support: async (req: Request, res: Response) => {
      requireAll(req, ['analytics.support.read', 'support.tickets.read'])
      const context = staffContext(req)
      res.json(await envelope(pool, context, await getSupportAnalytics(pool, context.scope, context.range)))
    },
    commercial: async (req: Request, res: Response) => {
      const grants = requireAll(req, ['analytics.commercial.read'])
      const readable = grants.permissions.some((permission) =>
        ['commercial.proposals.read', 'commercial.contracts.read', 'commercial.invoices.read', 'commercial.payments.read'].includes(
          permission,
        ),
      )
      if (!readable) throw forbiddenError()
      const context = staffContext(req)
      res.json(await envelope(pool, context, await getCommercialAnalytics(pool, context.scope, context.range, grants)))
    },
    report: async (req: Request, res: Response) => {
      const key = reportKey(req)
      const grants = grantsOf(req)
      if (!canReadReport(grants, key)) throw forbiddenError()
      const context = staffContext(req)
      const report = await buildReport(pool, key, { ...context, grants })
      const body = await envelope(pool, context, { report: { key: report.key, title: report.title, columns: report.columns, rows: report.rows } })
      res.json({ ...body, meta: { rowCount: report.rows.length, truncated: report.truncated } })
    },
    exportCsv: async (req: Request, res: Response) => {
      const key = reportKey(req)
      const grants = grantsOf(req)
      if (!canReadReport(grants, key)) throw forbiddenError()
      const context = staffContext(req)
      const report = await buildReport(pool, key, { ...context, grants })
      const filter = context.scope.filter
      // Exports leave the platform, so each one is audited. Dashboard reads are not.
      await recordStaffAudit(pool, staffActor(req), {
        action: 'ANALYTICS_REPORT_EXPORTED',
        resourceType: 'analytics_report',
        resourceId: key,
        organizationId: filter && filter !== 'unassigned' ? filter : null,
        metadata: {
          report: key,
          preset: context.range.preset,
          from: context.range.from,
          to: context.range.to,
          scope: !filter ? 'ALL' : filter === 'unassigned' ? 'UNASSIGNED' : 'ORGANIZATION',
          rows: report.rows.length,
          truncated: report.truncated,
        },
      })
      res.setHeader('Content-Type', 'text/csv; charset=utf-8')
      res.setHeader('Content-Disposition', `attachment; filename="sst-${key}-report-${context.range.from}-to-${context.range.to}.csv"`)
      res.send(toCsv(report.columns, report.rows))
    },
    client: {
      summary: async (req: Request, res: Response) => {
        const scope = requireClientOrganizationScope(req)
        const query = parseOrThrow(clientAnalyticsQuerySchema, req.query, QUERY_INVALID)
        const range = resolveRange(query)
        const data = await getClientAnalytics(pool, {
          organizationId: scope.organizationId,
          range,
          permissions: req.clientGrants?.permissions ?? [],
        })
        res.json({ data: { range: rangeView(range), ...data } })
      },
    },
  }
}
