import type { CrmScope } from '../auth/crmScope.ts'
import type { Pool } from '../db/pool.ts'
import { LEAD_STATUSES, type ActivityFeedItem, type LeadStatus, type LeadView } from '../domain/types.ts'
import { listActivityFeed } from '../repositories/activityRepository.ts'
import { countCompanies } from '../repositories/companyRepository.ts'
import { countContacts } from '../repositories/contactRepository.ts'
import { listLeadsPage, summarizeLeads } from '../repositories/leadRepository.ts'

const RECENT_LIMIT = 5

export type DashboardSummary = {
  organizationId: string | null
  leads: {
    total: number
    byStatus: Record<LeadStatus, number>
    assigned: number
    unassigned: number
    mine: number
  }
  companies: number | null
  contacts: number | null
  recentLeads: LeadView[]
  recentActivities: ActivityFeedItem[] | null
}

export async function getDashboardSummary(
  pool: Pool,
  input: {
    scope: CrmScope
    organizationId?: string
    staffUserId: string
    permissions: string[]
  },
): Promise<DashboardSummary> {
  const { scope, organizationId, permissions } = input
  const can = (permission: string) => permissions.includes(permission)
  const [statusRows, companies, contacts, recentLeads, recentActivities] = await Promise.all([
    summarizeLeads(pool, scope, organizationId, input.staffUserId),
    can('crm.companies.read') ? countCompanies(pool, scope, organizationId) : Promise.resolve(null),
    can('crm.contacts.read') ? countContacts(pool, scope, organizationId) : Promise.resolve(null),
    listLeadsPage(pool, scope, { organizationId }, { page: 1, limit: RECENT_LIMIT }),
    can('crm.activities.read')
      ? listActivityFeed(pool, scope, { organizationId }, { page: 1, limit: RECENT_LIMIT })
      : Promise.resolve(null),
  ])

  const byStatus = Object.fromEntries(LEAD_STATUSES.map((status) => [status, 0])) as Record<LeadStatus, number>
  let total = 0
  let assigned = 0
  let mine = 0
  for (const row of statusRows) {
    byStatus[row.status] = row.total
    total += row.total
    assigned += row.assigned
    mine += row.mine
  }

  return {
    organizationId: organizationId ?? null,
    leads: { total, byStatus, assigned, unassigned: total - assigned, mine },
    companies,
    contacts,
    recentLeads: recentLeads.rows,
    recentActivities: recentActivities?.rows ?? null,
  }
}
