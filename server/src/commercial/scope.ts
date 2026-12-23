import type { Request } from 'express'
import { SqlWhere } from '../repositories/crmQuery.ts'
import { validationError } from '../validation/errors.ts'

/**
 * Commercial records always belong to an organization, so there is no unassigned pool:
 * staff see only organizations with an ACTIVE membership in an ACTIVE organization.
 * ADMIN does not imply every organization.
 */
export type CommercialScope = { organizationIds: string[] }

export function commercialScope(req: Request): CommercialScope {
  return { organizationIds: req.staffOrganizationIds ?? [] }
}

export function inScope(scope: CommercialScope, organizationId: string): boolean {
  return scope.organizationIds.includes(organizationId)
}

/** A requested organization outside the scope matches nothing; it never widens access. */
export function addCommercialScope(
  where: SqlWhere,
  scope: CommercialScope,
  column: string,
  organizationFilter: string | undefined,
) {
  if (organizationFilter) {
    if (!inScope(scope, organizationFilter)) {
      where.add('FALSE')
      return
    }
    where.add(`${column} = ${where.param(organizationFilter)}::uuid`)
    return
  }
  where.add(`${column} = ANY(${where.param(scope.organizationIds)}::uuid[])`)
}

export function resolveAccountOrganization(scope: CommercialScope, requested: string | undefined): string {
  if (requested) {
    if (!inScope(scope, requested)) throw validationError('organizationId is not in your authorized scope.')
    return requested
  }
  if (scope.organizationIds.length === 1) return scope.organizationIds[0]
  if (scope.organizationIds.length === 0) {
    throw validationError('An active organization membership is required to create a commercial account.')
  }
  throw validationError('organizationId is required when you belong to more than one organization.')
}
