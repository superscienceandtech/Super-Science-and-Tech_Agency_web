import { recordStaffAudit } from '../audit/staffAudit.ts'
import { log } from '../logging/logger.ts'
import type { Pool } from '../db/pool.ts'
import { withTransaction } from '../db/transaction.ts'
import { assertSupportedTimezone } from '../time/validateTimezone.ts'
import { notFoundError, validationError } from '../validation/errors.ts'
import { findStaffUserById } from '../auth/staffUserRepository.ts'
import {
  deleteStaffOrganization,
  getOrganizationById,
  getOrganizationBySlug,
  insertOrganization,
  insertStaffOrganization,
  listOrganizations,
  listOrganizationsForStaff,
  staffHasOrganization,
  updateOrganizationTimezone,
} from '../repositories/organizationRepository.ts'

function normalizeSlug(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

export async function createOrganization(
  pool: Pool,
  input: { name: string; slug?: string; timezone?: string },
  actor?: { staffUserId?: string; requestId?: string },
) {
  const slug = normalizeSlug(input.slug ?? input.name)
  if (!slug) throw validationError('slug must contain letters or numbers.')
  if (input.timezone !== undefined) await assertSupportedTimezone(pool, input.timezone)
  if (await getOrganizationBySlug(pool, slug)) {
    throw validationError('An organization with this slug already exists.')
  }
  const organization = await insertOrganization(pool, { name: input.name.trim(), slug, timezone: input.timezone })
  log('info', 'ORGANIZATION_CREATED', {
    requestId: actor?.requestId,
    organizationId: organization.id,
    actorStaffUserId: actor?.staffUserId,
  })
  return organization
}

/** Changes which calendar days analytics periods cover for this organization. Stored timestamps never change. */
export async function setOrganizationTimezone(
  pool: Pool,
  input: { organizationId: string; timezone: string },
  actor: { staffUserId: string; requestId?: string },
) {
  await assertSupportedTimezone(pool, input.timezone)
  return withTransaction(pool, async (client) => {
    const current = await getOrganizationById(client, input.organizationId)
    if (!current) throw notFoundError('Organization not found.')
    if (current.timezone === input.timezone) return current
    const updated = await updateOrganizationTimezone(client, input.organizationId, input.timezone)
    if (!updated) throw notFoundError('Organization not found.')
    await recordStaffAudit(client, actor, {
      action: 'ORGANIZATION_TIMEZONE_CHANGED',
      resourceType: 'organization',
      resourceId: updated.id,
      organizationId: updated.id,
      metadata: { fromTimezone: current.timezone, toTimezone: updated.timezone },
    })
    return updated
  })
}

export function listAllOrganizations(pool: Pool) {
  return listOrganizations(pool)
}

export function listMembershipOrganizations(pool: Pool, staffUserId: string) {
  return listOrganizationsForStaff(pool, staffUserId)
}

export async function assignStaffOrganization(
  pool: Pool,
  input: { staffUserId: string; organizationId: string },
  actor?: { staffUserId?: string; requestId?: string },
) {
  const user = await findStaffUserById(pool, input.staffUserId)
  if (!user) throw notFoundError('Staff user not found.')
  const organization = await getOrganizationById(pool, input.organizationId)
  if (!organization) throw notFoundError('Organization not found.')
  if (await staffHasOrganization(pool, user.id, organization.id)) {
    throw validationError('That organization is already assigned.')
  }
  try {
    await insertStaffOrganization(pool, user.id, organization.id)
  } catch (error) {
    const code = typeof error === 'object' && error && 'code' in error ? String(error.code) : ''
    if (code === '23505') throw validationError('That organization is already assigned.')
    throw error
  }
  log('info', 'STAFF_ORGANIZATION_ASSIGNED', {
    requestId: actor?.requestId,
    staffUserId: user.id,
    organizationId: organization.id,
    actorStaffUserId: actor?.staffUserId,
  })
}

export async function removeStaffOrganization(
  pool: Pool,
  input: { staffUserId: string; organizationId: string },
  actor?: { staffUserId?: string; requestId?: string },
) {
  const user = await findStaffUserById(pool, input.staffUserId)
  if (!user) throw notFoundError('Staff user not found.')
  const removed = await deleteStaffOrganization(pool, user.id, input.organizationId)
  if (!removed) throw validationError('That organization is not assigned.')
  log('info', 'STAFF_ORGANIZATION_REMOVED', {
    requestId: actor?.requestId,
    staffUserId: user.id,
    organizationId: input.organizationId,
    actorStaffUserId: actor?.staffUserId,
  })
}
