import type { StaffGrants } from '../auth/authorizationRepository.ts'
import type { Permission } from '../auth/permissions.ts'
import type { Pool } from '../db/pool.ts'
import {
  canReadCommercialAnalyticsReport,
  commercialByOrganization,
  invoiceCountsByOrganization,
} from './commercialAnalytics.ts'
import { crmByOrganization } from './crmAnalytics.ts'
import type { ReportColumn, ReportRow } from './csv.ts'
import type { ResolvedRange } from './dateRange.ts'
import { projectsByOrganization } from './projectAnalytics.ts'
import { scopeOrganizations, type AnalyticsScope } from './scope.ts'
import { supportByOrganization } from './supportAnalytics.ts'
import type { ReportKey } from './validation.ts'

/** Reports are tables built from the same per-organization analytics functions the dashboards use. */
export const MAX_REPORT_ROWS = 500

export type Report = {
  key: ReportKey
  title: string
  columns: ReportColumn[]
  rows: ReportRow[]
  truncated: boolean
}

/** Every listed permission is required. The organizations report adds columns per domain permission. */
export const REPORT_PERMISSIONS: Record<ReportKey, readonly Permission[]> = {
  crm: ['analytics.crm.read', 'crm.leads.read'],
  projects: ['analytics.projects.read'],
  support: ['analytics.support.read', 'support.tickets.read'],
  commercial: ['analytics.commercial.read', 'commercial.invoices.read', 'commercial.payments.read'],
  organizations: ['analytics.dashboard.read'],
}

export function canReadReport(grants: StaffGrants, key: ReportKey): boolean {
  return REPORT_PERMISSIONS[key].every((permission) => grants.permissions.includes(permission))
}

const text = (key: string, label: string): ReportColumn => ({ key, label, type: 'text' })
const count = (key: string, label: string): ReportColumn => ({ key, label, type: 'count' })
const money = (key: string, label: string): ReportColumn => ({ key, label, type: 'money' })

/** Rows carry only the declared columns, so no extra field from a query result can leak into a report. */
export function bounded(key: ReportKey, title: string, columns: ReportColumn[], rows: ReportRow[]): Report {
  const projected = rows
    .slice(0, MAX_REPORT_ROWS)
    .map((row) => Object.fromEntries(columns.map((column) => [column.key, row[column.key] ?? null])) as ReportRow)
  return { key, title, columns, rows: projected, truncated: rows.length > MAX_REPORT_ROWS }
}

async function organizationsReport(pool: Pool, scope: AnalyticsScope, range: ResolvedRange, grants: StaffGrants) {
  const can = (permission: Permission) => grants.permissions.includes(permission)
  const [organizations, crm, projects, support, invoices] = await Promise.all([
    scopeOrganizations(pool, scope),
    can('crm.leads.read') ? crmByOrganization(pool, scope, range) : null,
    can('analytics.projects.read') ? projectsByOrganization(pool, scope, range) : null,
    can('support.tickets.read') ? supportByOrganization(pool, scope, range) : null,
    can('commercial.invoices.read') ? invoiceCountsByOrganization(pool, scope, range) : null,
  ])
  const columns: ReportColumn[] = [text('organization', 'Organization')]
  if (crm) columns.push(count('openLeads', 'Open leads'), count('leadsCreated', 'Leads created in period'))
  if (projects) columns.push(count('activeProjects', 'Active projects'), count('overdueMilestones', 'Overdue milestones'))
  if (support) columns.push(count('openTickets', 'Open tickets'), count('ticketsCreated', 'Tickets created in period'))
  if (invoices) columns.push(count('invoicesIssued', 'Invoices issued in period'), count('unpaidInvoices', 'Unpaid invoices'))
  const bySlug = <T extends { slug: string | null }>(rows: T[] | null) => new Map((rows ?? []).map((row) => [row.slug, row]))
  const crmRows = bySlug(crm)
  const projectRows = bySlug(projects)
  const supportRows = bySlug(support)
  const rows = organizations.map((organization) => {
    const row: ReportRow = { organization: organization.name }
    if (crm) {
      row.openLeads = crmRows.get(organization.slug)?.openLeads ?? 0
      row.leadsCreated = crmRows.get(organization.slug)?.createdInPeriod ?? 0
    }
    if (projects) {
      row.activeProjects = projectRows.get(organization.slug)?.active ?? 0
      row.overdueMilestones = projectRows.get(organization.slug)?.overdueMilestones ?? 0
    }
    if (support) {
      row.openTickets = supportRows.get(organization.slug)?.open ?? 0
      row.ticketsCreated = supportRows.get(organization.slug)?.createdInPeriod ?? 0
    }
    if (invoices) {
      row.invoicesIssued = invoices.get(organization.id)?.issued ?? 0
      row.unpaidInvoices = invoices.get(organization.id)?.unpaid ?? 0
    }
    return row
  })
  return bounded('organizations', 'Organization summary', columns, rows)
}

export async function buildReport(
  pool: Pool,
  key: ReportKey,
  input: { scope: AnalyticsScope; range: ResolvedRange; grants: StaffGrants },
): Promise<Report> {
  const { scope, range, grants } = input
  switch (key) {
    case 'crm': {
      const rows = await crmByOrganization(pool, scope, range)
      return bounded(
        key,
        'CRM report',
        [
          text('organization', 'Organization'),
          count('totalLeads', 'Total leads'),
          count('openLeads', 'Open leads'),
          count('createdInPeriod', 'Leads created in period'),
          count('wonOfCreated', 'Created in period, now won'),
          count('lostOfCreated', 'Created in period, now lost'),
        ],
        rows,
      )
    }
    case 'projects': {
      const rows = await projectsByOrganization(pool, scope, range)
      return bounded(
        key,
        'Project report',
        [
          text('organization', 'Organization'),
          count('totalProjects', 'Projects'),
          count('planned', 'Planned'),
          count('active', 'Active'),
          count('onHold', 'On hold'),
          count('completed', 'Completed'),
          count('cancelled', 'Cancelled'),
          count('milestones', 'Milestones'),
          count('milestonesCompleted', 'Milestones completed'),
          count('overdueMilestones', 'Overdue milestones'),
          count('milestonesCompletedInPeriod', 'Milestones completed in period'),
        ],
        rows,
      )
    }
    case 'support': {
      const rows = await supportByOrganization(pool, scope, range)
      return bounded(
        key,
        'Support report',
        [
          text('organization', 'Organization'),
          count('createdInPeriod', 'Tickets created in period'),
          count('resolvedInPeriod', 'Tickets resolved in period'),
          count('open', 'Open tickets'),
          count('pending', 'Pending client'),
          { key: 'averageResolutionSeconds', label: 'Average resolution (seconds)', type: 'seconds' },
        ],
        rows,
      )
    }
    case 'commercial': {
      if (!canReadCommercialAnalyticsReport(grants)) return bounded(key, 'Commercial report', [], [])
      const rows = await commercialByOrganization(pool, scope, range, MAX_REPORT_ROWS + 1)
      return bounded(
        key,
        'Commercial report',
        [
          text('organization', 'Organization'),
          text('currency', 'Currency'),
          count('invoicesIssued', 'Invoices issued in period'),
          money('invoiced', 'Invoiced in period'),
          money('received', 'Payments received in period'),
          money('refunded', 'Payments refunded in period'),
          money('outstanding', 'Outstanding now'),
          money('overdue', 'Overdue now'),
        ],
        rows,
      )
    }
    case 'organizations':
      return organizationsReport(pool, scope, range, grants)
  }
}
