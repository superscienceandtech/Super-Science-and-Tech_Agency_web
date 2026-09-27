import type { Request, Response } from 'express'
import { getClientAnalytics } from '../analytics/clientAnalytics.ts'
import { getCommercialAnalytics } from '../analytics/commercialAnalytics.ts'
import { getCrmAnalytics } from '../analytics/crmAnalytics.ts'
import { toCsv } from '../analytics/csv.ts'
import { getDashboardAnalytics } from '../analytics/dashboardService.ts'
import { rangeView, resolveRange, type ResolvedRange } from '../analytics/dateRange.ts'
import { exportFilename, REPORT_SCHEMA_VERSION, reportPdf, type ExportFormat, type ReportDocument } from '../analytics/exportDocument.ts'
import { getProjectAnalytics } from '../analytics/projectAnalytics.ts'
import { buildReport, canReadReport } from '../analytics/reports.ts'
import {
  createSavedReport,
  deleteSavedReport,
  deleteSchedule,
  listRuns,
  listSavedReports,
  runForDownload,
  savedReportInputSchema,
  saveSchedule,
  scheduleInputSchema,
} from '../analytics/savedReports.ts'
import { describeScope, staffAnalyticsScope, type AnalyticsScope } from '../analytics/scope.ts'
import { getStaffOperations } from '../analytics/staffAnalytics.ts'
import { getSupportAnalytics } from '../analytics/supportAnalytics.ts'
import { clientAnalyticsQuerySchema, isReportKey, staffAnalyticsQuerySchema, type ReportKey } from '../analytics/validation.ts'
import { recordStaffAudit } from '../audit/staffAudit.ts'
import type { StaffGrants } from '../auth/authorizationRepository.ts'
import type { Permission } from '../auth/permissions.ts'
import type { Pool } from '../db/pool.ts'
import { log } from '../logging/logger.ts'
import { requireClientOrganizationScope } from '../portal/scope.ts'
import { getOrganizationTimezone } from '../repositories/organizationRepository.ts'
import { DEFAULT_TIMEZONE } from '../time/timezone.ts'
import { forbiddenError, notFoundError, validationError } from '../validation/errors.ts'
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

/**
 * The period is resolved in the organization's timezone when exactly one organization is in scope,
 * and in UTC otherwise, so a multi-organization total never mixes calendar days.
 */
async function timezoneFor(pool: Pool, scope: AnalyticsScope): Promise<string> {
  if (!scope.filter || scope.filter === 'unassigned') return DEFAULT_TIMEZONE
  return (await getOrganizationTimezone(pool, scope.filter)) ?? DEFAULT_TIMEZONE
}

/** Parses the query, checks the organization, then resolves the period on the server before any query runs. */
async function staffContext(pool: Pool, req: Request) {
  const query = parseOrThrow(staffAnalyticsQuerySchema, req.query, QUERY_INVALID)
  const scope = staffAnalyticsScope(req.staffOrganizationIds, query.organizationId)
  const range = resolveRange(query, new Date(), await timezoneFor(pool, scope))
  return { range, scope, staffUserId: staffActor(req).staffUserId }
}

async function envelope(pool: Pool, context: { range: ResolvedRange; scope: AnalyticsScope }, body: object) {
  return { data: { range: rangeView(context.range), scope: await describeScope(pool, context.scope), ...body } }
}

function reportKey(req: Request): ReportKey {
  const key = req.params.report
  if (!isReportKey(key)) throw notFoundError('Report not found.')
  return key
}

function scopeKind(scope: AnalyticsScope): 'ALL' | 'UNASSIGNED' | 'ORGANIZATION' {
  return !scope.filter ? 'ALL' : scope.filter === 'unassigned' ? 'UNASSIGNED' : 'ORGANIZATION'
}

function sendDocument(res: Response, document: ReportDocument, format: ExportFormat) {
  res.setHeader('Content-Disposition', `attachment; filename="${exportFilename(document.key, document.range, format)}"`)
  if (format === 'csv') {
    res.setHeader('Content-Type', 'text/csv; charset=utf-8')
    res.send(toCsv(document.columns, document.rows))
  } else {
    res.setHeader('Content-Type', 'application/pdf')
    res.send(reportPdf(document))
  }
}

function savedContext(req: Request) {
  return { owner: staffActor(req).staffUserId, grants: grantsOf(req), organizationIds: req.staffOrganizationIds ?? [] }
}

export function analyticsController(pool: Pool) {
  const exportReport = (format: ExportFormat) => async (req: Request, res: Response) => {
    const key = reportKey(req)
    const grants = grantsOf(req)
    if (!canReadReport(grants, key)) throw forbiddenError()
    const context = await staffContext(pool, req)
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
        format,
        preset: context.range.preset,
        from: context.range.from,
        to: context.range.to,
        timezone: context.range.timezone,
        scope: scopeKind(context.scope),
        rows: report.rows.length,
        truncated: report.truncated,
      },
    })
    sendDocument(
      res,
      {
        ...report,
        range: rangeView(context.range),
        scope: await describeScope(pool, context.scope),
        generatedAt: context.range.asOf,
      },
      format,
    )
  }

  const exportRun = (format: ExportFormat) => async (req: Request, res: Response) => {
    const context = savedContext(req)
    const run = await runForDownload(pool, String(req.params.id), context)
    await recordStaffAudit(pool, staffActor(req), {
      action: 'ANALYTICS_REPORT_EXPORTED',
      resourceType: 'analytics_report_run',
      resourceId: String(req.params.id),
      organizationId: run.organizationId,
      metadata: {
        report: run.document.key,
        format,
        source: 'SCHEDULED_RUN',
        from: run.document.range.from,
        to: run.document.range.to,
        timezone: run.document.range.timezone,
        scope: run.scopeKind,
        rows: run.document.rows.length,
        truncated: run.document.truncated,
      },
    })
    sendDocument(res, run.document, format)
  }

  return {
    dashboard: async (req: Request, res: Response) => {
      const grants = grantsOf(req)
      const context = await staffContext(pool, req)
      const data = await getDashboardAnalytics(pool, { ...context, grants })
      res.json(await envelope(pool, context, data))
    },
    crm: async (req: Request, res: Response) => {
      const grants = requireAll(req, ['analytics.crm.read', 'crm.leads.read'])
      const context = await staffContext(pool, req)
      res.json(await envelope(pool, context, await getCrmAnalytics(pool, { ...context, grants })))
    },
    projects: async (req: Request, res: Response) => {
      requireAll(req, ['analytics.projects.read'])
      const context = await staffContext(pool, req)
      res.json(await envelope(pool, context, await getProjectAnalytics(pool, context.scope, context.range)))
    },
    support: async (req: Request, res: Response) => {
      requireAll(req, ['analytics.support.read', 'support.tickets.read'])
      const context = await staffContext(pool, req)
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
      const context = await staffContext(pool, req)
      res.json(await envelope(pool, context, await getCommercialAnalytics(pool, context.scope, context.range, grants)))
    },
    staff: async (req: Request, res: Response) => {
      const grants = requireAll(req, ['analytics.staff.read'])
      const context = await staffContext(pool, req)
      if (context.scope.filter === 'unassigned') {
        throw validationError('Staff operations are reported per organization; the unassigned intake has no members.')
      }
      res.json(await envelope(pool, context, await getStaffOperations(pool, { ...context, grants })))
    },
    report: async (req: Request, res: Response) => {
      const key = reportKey(req)
      const grants = grantsOf(req)
      if (!canReadReport(grants, key)) throw forbiddenError()
      const context = await staffContext(pool, req)
      const report = await buildReport(pool, key, { ...context, grants })
      const body = await envelope(pool, context, { report: { key: report.key, title: report.title, columns: report.columns, rows: report.rows } })
      res.json({ ...body, meta: { schemaVersion: REPORT_SCHEMA_VERSION, rowCount: report.rows.length, truncated: report.truncated } })
    },
    exportCsv: exportReport('csv'),
    exportPdf: exportReport('pdf'),
    saved: {
      list: async (req: Request, res: Response) => {
        const context = savedContext(req)
        res.json({ data: await listSavedReports(pool, context.owner, context.grants, context.organizationIds) })
      },
      create: async (req: Request, res: Response) => {
        const input = parseOrThrow(savedReportInputSchema, req.body)
        res.status(201).json({ data: await createSavedReport(pool, input, savedContext(req)) })
      },
      remove: async (req: Request, res: Response) => {
        const context = savedContext(req)
        await deleteSavedReport(pool, context.owner, String(req.params.id), context.organizationIds)
        res.status(204).end()
      },
      saveSchedule: async (req: Request, res: Response) => {
        const input = parseOrThrow(scheduleInputSchema, req.body)
        const context = savedContext(req)
        res.json({
          data: await saveSchedule(pool, String(req.params.id), input, {
            actor: staffActor(req),
            grants: context.grants,
            organizationIds: context.organizationIds,
          }),
        })
      },
      removeSchedule: async (req: Request, res: Response) => {
        await deleteSchedule(pool, String(req.params.id), { actor: staffActor(req), organizationIds: req.staffOrganizationIds ?? [] })
        res.status(204).end()
      },
      runs: async (req: Request, res: Response) => {
        const context = savedContext(req)
        res.json({ data: await listRuns(pool, context.owner, String(req.params.id), context.organizationIds) })
      },
      exportRunCsv: exportRun('csv'),
      exportRunPdf: exportRun('pdf'),
    },
    client: {
      summary: async (req: Request, res: Response) => {
        const scope = requireClientOrganizationScope(req)
        const query = parseOrThrow(clientAnalyticsQuerySchema, req.query, QUERY_INVALID)
        const timezone = (await getOrganizationTimezone(pool, scope.organizationId)) ?? DEFAULT_TIMEZONE
        const range = resolveRange(query, new Date(), timezone)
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
