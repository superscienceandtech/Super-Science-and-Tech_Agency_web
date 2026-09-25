import type { Pool } from '../db/pool.ts'
import { insertActivity, listActivitiesForLead } from '../repositories/activityRepository.ts'
import { getLeadById } from '../repositories/leadRepository.ts'
import { notFoundError } from '../validation/errors.ts'
import type { CreateActivityInput } from '../validation/schemas.ts'

export async function listLeadActivities(pool: Pool, leadId: string) {
  if (!(await getLeadById(pool, leadId))) throw notFoundError('Lead not found.')
  return listActivitiesForLead(pool, leadId)
}

export async function addLeadActivity(pool: Pool, leadId: string, input: CreateActivityInput) {
  if (!(await getLeadById(pool, leadId))) throw notFoundError('Lead not found.')
  return insertActivity(pool, {
    type: input.type,
    leadId,
    description: input.description,
    createdBy: input.createdBy,
  })
}
