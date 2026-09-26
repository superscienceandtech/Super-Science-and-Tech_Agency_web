import { recordStaffAudit, type StaffActor } from '../audit/staffAudit.ts'
import type { CrmScope } from '../auth/crmScope.ts'
import type { Pool } from '../db/pool.ts'
import { insertActivity, listActivitiesForLead, listActivityFeed, type ActivityFeedFilters } from '../repositories/activityRepository.ts'
import type { PageInput } from '../repositories/crmQuery.ts'
import { getLeadById } from '../repositories/leadRepository.ts'
import { notFoundError } from '../validation/errors.ts'
import type { CreateActivityInput } from '../validation/schemas.ts'

export async function listLeadActivities(pool: Pool, leadId: string, scope: CrmScope) {
  if (!(await getLeadById(pool, leadId, scope))) throw notFoundError('Lead not found.')
  return listActivitiesForLead(pool, leadId)
}

export async function listActivities(pool: Pool, scope: CrmScope, filters: ActivityFeedFilters, page: PageInput) {
  const result = await listActivityFeed(pool, scope, filters, page)
  return { data: result.rows, meta: { page: page.page, limit: page.limit, total: result.total } }
}

export async function addLeadActivity(
  pool: Pool,
  leadId: string,
  input: CreateActivityInput,
  scope: CrmScope,
  actor: StaffActor,
) {
  const lead = await getLeadById(pool, leadId, scope)
  if (!lead) throw notFoundError('Lead not found.')
  const activity = await insertActivity(pool, {
    type: input.type,
    leadId,
    description: input.description,
    actorStaffUserId: actor.staffUserId,
  })
  await recordStaffAudit(pool, actor, {
    action: 'ACTIVITY_CREATED',
    resourceType: 'activity',
    resourceId: activity.id,
    organizationId: lead.organizationId,
    metadata: { type: activity.type, leadId },
  })
  return activity
}
