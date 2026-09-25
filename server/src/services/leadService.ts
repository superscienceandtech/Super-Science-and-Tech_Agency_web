import type { CrmScope } from '../auth/crmScope.ts'
import { resolveCreateOrganizationId } from '../auth/crmScope.ts'
import type { Pool } from '../db/pool.ts'
import { insertActivity } from '../repositories/activityRepository.ts'
import { getCompanyById } from '../repositories/companyRepository.ts'
import { getContactById } from '../repositories/contactRepository.ts'
import { getLeadById, insertLead, listLeads, updateLead } from '../repositories/leadRepository.ts'
import { notFoundError, validationError } from '../validation/errors.ts'
import type { CreateLeadInput, PatchLeadInput } from '../validation/schemas.ts'

export async function listAllLeads(pool: Pool, scope: CrmScope) {
  return listLeads(pool, scope)
}

export async function getLead(pool: Pool, id: string, scope: CrmScope) {
  const lead = await getLeadById(pool, id, scope)
  if (!lead) throw notFoundError('Lead not found.')
  return lead
}

export async function createLead(pool: Pool, input: CreateLeadInput, scope: CrmScope) {
  const organizationId = resolveCreateOrganizationId(scope, input.organizationId)
  if (input.companyId) {
    const company = await getCompanyById(pool, input.companyId, scope)
    if (!company) throw validationError('companyId does not match an existing company.')
    if (company.organizationId !== organizationId) {
      throw validationError('companyId does not belong to the same organization.')
    }
  }
  if (input.contactId) {
    const contact = await getContactById(pool, input.contactId, scope)
    if (!contact) throw validationError('contactId does not match an existing contact.')
    if (contact.organizationId !== organizationId) {
      throw validationError('contactId does not belong to the same organization.')
    }
  }
  const lead = await insertLead(pool, { ...input, organizationId })
  await insertActivity(pool, {
    type: 'STATUS_CHANGE',
    leadId: lead.id,
    description: `Lead created with status ${lead.status}.`,
    createdBy: 'system',
  })
  return lead
}

export async function patchLead(pool: Pool, id: string, input: PatchLeadInput, scope: CrmScope) {
  const current = await getLeadById(pool, id, scope)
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
