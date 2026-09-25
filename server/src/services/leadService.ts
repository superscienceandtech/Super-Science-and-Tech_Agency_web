import type { Pool } from '../db/pool.ts'
import { insertActivity } from '../repositories/activityRepository.ts'
import { getCompanyById } from '../repositories/companyRepository.ts'
import { getContactById } from '../repositories/contactRepository.ts'
import { getLeadById, insertLead, listLeads, updateLead } from '../repositories/leadRepository.ts'
import { notFoundError, validationError } from '../validation/errors.ts'
import type { CreateLeadInput, PatchLeadInput } from '../validation/schemas.ts'

export async function listAllLeads(pool: Pool) {
  return listLeads(pool)
}

export async function getLead(pool: Pool, id: string) {
  const lead = await getLeadById(pool, id)
  if (!lead) throw notFoundError('Lead not found.')
  return lead
}

export async function createLead(pool: Pool, input: CreateLeadInput) {
  if (input.companyId && !(await getCompanyById(pool, input.companyId))) {
    throw validationError('companyId does not match an existing company.')
  }
  if (input.contactId && !(await getContactById(pool, input.contactId))) {
    throw validationError('contactId does not match an existing contact.')
  }
  const lead = await insertLead(pool, input)
  await insertActivity(pool, {
    type: 'STATUS_CHANGE',
    leadId: lead.id,
    description: `Lead created with status ${lead.status}.`,
    createdBy: 'system',
  })
  return lead
}

export async function patchLead(pool: Pool, id: string, input: PatchLeadInput) {
  const current = await getLeadById(pool, id)
  if (!current) throw notFoundError('Lead not found.')
  const updated = await updateLead(pool, id, input)
  if (!updated) throw notFoundError('Lead not found.')
  if (input.status && input.status !== current.status) {
    await insertActivity(pool, {
      type: 'STATUS_CHANGE',
      leadId: id,
      description: `Status changed from ${current.status} to ${input.status}.`,
      createdBy: 'system',
    })
  }
  return updated
}
