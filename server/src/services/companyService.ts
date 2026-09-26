import { recordStaffAudit, type StaffActor } from '../audit/staffAudit.ts'
import type { CrmScope } from '../auth/crmScope.ts'
import { resolveCreateOrganizationId } from '../auth/crmScope.ts'
import type { Pool } from '../db/pool.ts'
import { getCompanyById, insertCompany, listCompaniesPage, type CompanyListFilters } from '../repositories/companyRepository.ts'
import type { PageInput } from '../repositories/crmQuery.ts'
import { notFoundError } from '../validation/errors.ts'
import type { CreateCompanyInput } from '../validation/schemas.ts'

export async function listCompanies(pool: Pool, scope: CrmScope, filters: CompanyListFilters, page: PageInput) {
  const result = await listCompaniesPage(pool, scope, filters, page)
  return { data: result.rows, meta: { page: page.page, limit: page.limit, total: result.total } }
}

export async function getCompany(pool: Pool, id: string, scope: CrmScope) {
  const company = await getCompanyById(pool, id, scope)
  if (!company) throw notFoundError('Company not found.')
  return company
}

export async function createCompany(pool: Pool, input: CreateCompanyInput, scope: CrmScope, actor: StaffActor) {
  const organizationId = resolveCreateOrganizationId(scope, input.organizationId)
  const company = await insertCompany(pool, { ...input, organizationId })
  await recordStaffAudit(pool, actor, {
    action: 'COMPANY_CREATED',
    resourceType: 'company',
    resourceId: company.id,
    organizationId: company.organizationId,
  })
  return company
}
