import { addScope, SqlWhere } from '../repositories/crmQuery.ts'
import type { Db } from './sql.ts'
import { validationError } from '../validation/errors.ts'

/**
 * The organizations an analytics query may aggregate. `organizationIds` is the caller's
 * ACTIVE membership list (never "all organizations", even for ADMIN); `filter` narrows it.
 */
export type AnalyticsScope = {
  organizationIds: string[]
  filter: string | undefined
}

export type ScopeView = {
  kind: 'ALL' | 'ORGANIZATION' | 'UNASSIGNED'
  organization: { name: string; slug: string } | null
}

/** Rejects an organization outside the caller's memberships instead of silently returning zeros. */
export function staffAnalyticsScope(organizationIds: string[] | undefined, requested: string | undefined): AnalyticsScope {
  const ids = organizationIds ?? []
  if (requested && requested !== 'unassigned' && !ids.includes(requested)) {
    throw validationError('organizationId is not in your authorized scope.')
  }
  return { organizationIds: ids, filter: requested }
}

export function clientAnalyticsScope(organizationId: string): AnalyticsScope {
  return { organizationIds: [organizationId], filter: organizationId }
}

/** For records that always belong to an organization. "unassigned" matches nothing. */
export function organizationPredicate(where: SqlWhere, scope: AnalyticsScope, column: string): string {
  if (scope.filter === 'unassigned') return 'FALSE'
  if (scope.filter) return `${column} = ${where.param(scope.filter)}::uuid`
  return `${column} = ANY(${where.param(scope.organizationIds)}::uuid[])`
}

export function addOrganizationScope(where: SqlWhere, scope: AnalyticsScope, column: string) {
  where.add(organizationPredicate(where, scope, column))
}

/** CRM records follow the P5 rule: unassigned intake (NULL organization) plus active memberships. */
export function addCrmScope(where: SqlWhere, scope: AnalyticsScope, column: string) {
  addScope(where, { organizationIds: scope.organizationIds }, column, scope.filter)
}

export type ScopedOrganization = { id: string; name: string; slug: string }

/** Organizations listed in per-organization breakdowns, so organizations without records still show zeros. */
export async function scopeOrganizations(db: Db, scope: AnalyticsScope): Promise<ScopedOrganization[]> {
  const where = new SqlWhere()
  addOrganizationScope(where, scope, 'o.id')
  const result = await db.query<ScopedOrganization>(
    `SELECT o.id, o.name, o.slug FROM organizations o ${where.toSql()} ORDER BY lower(o.name), o.slug`,
    where.params,
  )
  return result.rows
}

export async function describeScope(db: Db, scope: AnalyticsScope): Promise<ScopeView> {
  if (scope.filter === 'unassigned') return { kind: 'UNASSIGNED', organization: null }
  if (!scope.filter) return { kind: 'ALL', organization: null }
  const result = await db.query<{ name: string; slug: string }>('SELECT name, slug FROM organizations WHERE id = $1', [
    scope.filter,
  ])
  const row = result.rows[0]
  return { kind: 'ORGANIZATION', organization: row ? { name: row.name, slug: row.slug } : null }
}
