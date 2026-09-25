import type { Pool, PoolClient } from '../db/pool.ts'
import { validationError } from '../validation/errors.ts'

type Db = Pool | PoolClient

export type CrmScope = {
  organizationIds: string[]
}

export async function loadStaffOrganizationIds(db: Db, staffUserId: string): Promise<string[]> {
  const result = await db.query<{ organization_id: string }>(
    `SELECT suo.organization_id
     FROM staff_user_organizations suo
     JOIN organizations o ON o.id = suo.organization_id
     WHERE suo.staff_user_id = $1 AND o.status = 'ACTIVE'
     ORDER BY o.slug`,
    [staffUserId],
  )
  return result.rows.map((row) => row.organization_id)
}

export function recordIsVisible(scope: CrmScope, organizationId: string | null): boolean {
  if (organizationId === null) return true
  return scope.organizationIds.includes(organizationId)
}

export function crmScopeFromIds(organizationIds: string[] | undefined): CrmScope {
  return { organizationIds: organizationIds ?? [] }
}

export function resolveCreateOrganizationId(scope: CrmScope, requested: string | undefined): string | null {
  if (requested) {
    if (!scope.organizationIds.includes(requested)) {
      throw validationError('organizationId is not in your authorized scope.')
    }
    return requested
  }
  if (scope.organizationIds.length === 1) return scope.organizationIds[0]
  if (scope.organizationIds.length === 0) return null
  throw validationError('organizationId is required when you belong to more than one organization.')
}
