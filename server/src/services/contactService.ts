import { recordStaffAudit, type StaffActor } from '../audit/staffAudit.ts'
import type { CrmScope } from '../auth/crmScope.ts'
import { resolveCreateOrganizationId } from '../auth/crmScope.ts'
import type { Pool } from '../db/pool.ts'
import { getCompanyById } from '../repositories/companyRepository.ts'
import {
  findContactByEmailInOrganization,
  getContactViewById,
  insertContact,
  listContactsPage,
  type ContactListFilters,
} from '../repositories/contactRepository.ts'
import type { PageInput } from '../repositories/crmQuery.ts'
import { conflictError, notFoundError, validationError } from '../validation/errors.ts'
import type { CreateContactInput } from '../validation/schemas.ts'

export async function listContacts(pool: Pool, scope: CrmScope, filters: ContactListFilters, page: PageInput) {
  const result = await listContactsPage(pool, scope, filters, page)
  return { data: result.rows, meta: { page: page.page, limit: page.limit, total: result.total } }
}

export async function getContact(pool: Pool, id: string, scope: CrmScope) {
  const contact = await getContactViewById(pool, id, scope)
  if (!contact) throw notFoundError('Contact not found.')
  return contact
}

export async function createContact(pool: Pool, input: CreateContactInput, scope: CrmScope, actor: StaffActor) {
  const organizationId = resolveCreateOrganizationId(scope, input.organizationId)
  if (input.companyId) {
    const company = await getCompanyById(pool, input.companyId, scope)
    if (!company) throw validationError('companyId does not match an existing company.')
    if (company.organizationId !== organizationId) {
      throw validationError('companyId does not belong to the same organization.')
    }
  }
  const existing = await findContactByEmailInOrganization(pool, input.email, organizationId)
  if (existing) throw conflictError('A contact with this email already exists.')
  const contact = await insertContact(pool, {
    firstName: input.firstName,
    lastName: input.lastName ?? '',
    email: input.email,
    phone: input.phone,
    companyId: input.companyId,
    jobTitle: input.jobTitle,
    notes: input.notes,
    organizationId,
  })
  await recordStaffAudit(pool, actor, {
    action: 'CONTACT_CREATED',
    resourceType: 'contact',
    resourceId: contact.id,
    organizationId: contact.organizationId,
  })
  return getContact(pool, contact.id, scope)
}
