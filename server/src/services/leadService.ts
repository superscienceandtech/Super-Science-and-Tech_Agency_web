import { recordStaffAudit, type StaffActor } from '../audit/staffAudit.ts'
import type { CrmScope } from '../auth/crmScope.ts'
import { resolveCreateOrganizationId } from '../auth/crmScope.ts'
import type { Pool } from '../db/pool.ts'
import { insertActivity } from '../repositories/activityRepository.ts'
import { getCompanyById } from '../repositories/companyRepository.ts'
import { getContactById } from '../repositories/contactRepository.ts'
import type { PageInput } from '../repositories/crmQuery.ts'
import {
  getLeadById,
  getLeadViewById,
  insertLead,
  listAssignableStaff,
  listLeadsPage,
  setLeadOwner,
  updateLead,
  type LeadListFilters,
} from '../repositories/leadRepository.ts'
import { notFoundError, validationError } from '../validation/errors.ts'
import type { AssignLeadInput, CreateLeadInput, PatchLeadInput } from '../validation/schemas.ts'

export async function listLeads(pool: Pool, scope: CrmScope, filters: LeadListFilters, page: PageInput) {
  const result = await listLeadsPage(pool, scope, filters, page)
  return { data: result.rows, meta: { page: page.page, limit: page.limit, total: result.total } }
}

export async function getLead(pool: Pool, id: string, scope: CrmScope) {
  const lead = await getLeadViewById(pool, id, scope)
  if (!lead) throw notFoundError('Lead not found.')
  return lead
}

export async function createLead(pool: Pool, input: CreateLeadInput, scope: CrmScope, actor: StaffActor) {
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
    actorStaffUserId: actor.staffUserId,
  })
  await recordStaffAudit(pool, actor, {
    action: 'LEAD_CREATED',
    resourceType: 'lead',
    resourceId: lead.id,
    organizationId: lead.organizationId,
    metadata: { status: lead.status },
  })
  return getLead(pool, lead.id, scope)
}

export async function patchLead(pool: Pool, id: string, input: PatchLeadInput, scope: CrmScope, actor: StaffActor) {
  const current = await getLeadById(pool, id, scope)
  if (!current) throw notFoundError('Lead not found.')
  const updated = await updateLead(pool, id, input)
  if (!updated) throw notFoundError('Lead not found.')
  if (input.status && input.status !== current.status) {
    await insertActivity(pool, {
      type: 'STATUS_CHANGE',
      leadId: id,
      description: `Status changed from ${current.status} to ${input.status}.`,
      actorStaffUserId: actor.staffUserId,
    })
    await recordStaffAudit(pool, actor, {
      action: 'LEAD_STATUS_CHANGED',
      resourceType: 'lead',
      resourceId: id,
      organizationId: current.organizationId,
      metadata: { fromStatus: current.status, toStatus: input.status },
    })
  }
  return getLead(pool, id, scope)
}

export async function listLeadAssignees(pool: Pool, id: string, scope: CrmScope, actor: StaffActor) {
  const lead = await getLeadById(pool, id, scope)
  if (!lead) throw notFoundError('Lead not found.')
  return listAssignableStaff(pool, {
    leadOrganizationId: lead.organizationId,
    actorStaffUserId: actor.staffUserId,
    actorOrganizationIds: scope.organizationIds,
  })
}

export async function assignLead(pool: Pool, id: string, input: AssignLeadInput, scope: CrmScope, actor: StaffActor) {
  const current = await getLeadById(pool, id, scope)
  if (!current) throw notFoundError('Lead not found.')
  if (input.ownerId) {
    const [candidate] = await listAssignableStaff(pool, {
      leadOrganizationId: current.organizationId,
      actorStaffUserId: actor.staffUserId,
      actorOrganizationIds: scope.organizationIds,
      candidateId: input.ownerId,
    })
    if (!candidate) throw validationError('ownerId must be an active staff member who can access this lead.')
  }
  if (current.ownerId !== input.ownerId) {
    const updated = await setLeadOwner(pool, id, input.ownerId)
    if (!updated) throw notFoundError('Lead not found.')
    await recordStaffAudit(pool, actor, {
      action: 'LEAD_ASSIGNED',
      resourceType: 'lead',
      resourceId: id,
      organizationId: current.organizationId,
      metadata: {
        previousOwnerId: current.ownerId,
        ownerId: input.ownerId,
      },
    })
  }
  return getLead(pool, id, scope)
}
