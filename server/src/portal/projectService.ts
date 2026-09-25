import type { Pool } from '../db/pool.ts'
import { getOrganizationById } from '../repositories/organizationRepository.ts'
import { notFoundError, validationError } from '../validation/errors.ts'
import { toMilestonePublic, toProjectPublic } from './dtos.ts'
import {
  countProjectsForOrganization,
  getProjectBySlug,
  getProjectInOrganization,
  insertMilestone,
  insertProject,
  listMilestonesForProject,
  listProjectsForOrganization,
} from './projectRepository.ts'
import type { MilestoneStatus, ProjectStatus } from './types.ts'

function normalizeSlug(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

export async function createProject(
  pool: Pool,
  input: { organizationId: string; name: string; slug?: string; description?: string; status?: ProjectStatus },
) {
  const organization = await getOrganizationById(pool, input.organizationId)
  if (!organization) throw validationError('organizationId does not match an existing organization.')
  const slug = normalizeSlug(input.slug ?? input.name)
  if (!slug) throw validationError('slug must contain letters or numbers.')
  if (await getProjectBySlug(pool, organization.id, slug)) {
    throw validationError('A project with this slug already exists in the organization.')
  }
  return insertProject(pool, {
    organizationId: organization.id,
    name: input.name.trim(),
    slug,
    description: input.description?.trim() ?? '',
    status: input.status ?? 'PLANNED',
  })
}

export async function createMilestone(
  pool: Pool,
  input: {
    projectId: string
    title: string
    description?: string
    status?: MilestoneStatus
    position: number
    dueAt?: string
  },
) {
  const project = await pool.query('SELECT id FROM projects WHERE id = $1', [input.projectId])
  if (!project.rows[0]) throw validationError('projectId does not match an existing project.')
  return insertMilestone(pool, {
    projectId: input.projectId,
    title: input.title.trim(),
    description: input.description?.trim() ?? '',
    status: input.status ?? 'PLANNED',
    position: input.position,
    dueAt: input.dueAt,
  })
}

export async function listClientProjects(pool: Pool, organizationId: string, input: { page: number; limit: number }) {
  const total = await countProjectsForOrganization(pool, organizationId)
  const offset = (input.page - 1) * input.limit
  const projects = await listProjectsForOrganization(pool, organizationId, { offset, limit: input.limit })
  return {
    data: projects.map(toProjectPublic),
    meta: { page: input.page, limit: input.limit, total },
  }
}

export async function getClientProject(pool: Pool, organizationId: string, id: string) {
  const project = await getProjectInOrganization(pool, id, organizationId)
  if (!project) throw notFoundError('Project not found.')
  return toProjectPublic(project)
}

export async function listClientMilestones(pool: Pool, organizationId: string, projectId: string) {
  const project = await getProjectInOrganization(pool, projectId, organizationId)
  if (!project) throw notFoundError('Project not found.')
  const milestones = await listMilestonesForProject(pool, project.id)
  return { data: milestones.map(toMilestonePublic) }
}
