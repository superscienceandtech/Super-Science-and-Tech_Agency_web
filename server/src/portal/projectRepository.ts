import type { Pool, PoolClient } from '../db/pool.ts'
import type { Milestone, MilestoneStatus, Project, ProjectStatus } from './types.ts'

type Db = Pool | PoolClient

const iso = (value: Date | string) => new Date(value).toISOString()

function mapProject(row: Record<string, unknown>): Project {
  return {
    id: String(row.id),
    createdAt: iso(String(row.created_at)),
    updatedAt: iso(String(row.updated_at)),
    organizationId: String(row.organization_id),
    name: String(row.name),
    slug: String(row.slug),
    description: String(row.description),
    status: row.status as ProjectStatus,
  }
}

function mapMilestone(row: Record<string, unknown>): Milestone {
  return {
    id: String(row.id),
    createdAt: iso(String(row.created_at)),
    updatedAt: iso(String(row.updated_at)),
    projectId: String(row.project_id),
    title: String(row.title),
    description: String(row.description),
    status: row.status as MilestoneStatus,
    position: Number(row.position),
    dueAt: row.due_at ? iso(String(row.due_at)) : null,
    completedAt: row.completed_at ? iso(String(row.completed_at)) : null,
  }
}

export async function insertProject(
  db: Db,
  input: { organizationId: string; name: string; slug: string; description: string; status: ProjectStatus },
): Promise<Project> {
  const result = await db.query(
    `INSERT INTO projects (organization_id, name, slug, description, status)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING *`,
    [input.organizationId, input.name, input.slug, input.description, input.status],
  )
  return mapProject(result.rows[0])
}

export async function countProjectsForOrganization(db: Db, organizationId: string): Promise<number> {
  const result = await db.query<{ count: string }>(
    'SELECT count(*)::text AS count FROM projects WHERE organization_id = $1',
    [organizationId],
  )
  return Number(result.rows[0]?.count ?? 0)
}

export async function listProjectsForOrganization(
  db: Db,
  organizationId: string,
  input: { offset: number; limit: number },
): Promise<Array<Project & { milestoneCount: number }>> {
  const result = await db.query(
    `SELECT p.*, (SELECT count(*)::int FROM project_milestones m WHERE m.project_id = p.id) AS milestone_count
     FROM projects p
     WHERE p.organization_id = $1
     ORDER BY p.updated_at DESC, p.id DESC
     OFFSET $2 LIMIT $3`,
    [organizationId, input.offset, input.limit],
  )
  return result.rows.map((row) => ({ ...mapProject(row), milestoneCount: Number(row.milestone_count) }))
}

export async function getProjectInOrganization(
  db: Db,
  id: string,
  organizationId: string,
): Promise<(Project & { milestoneCount: number }) | undefined> {
  const result = await db.query(
    `SELECT p.*, (SELECT count(*)::int FROM project_milestones m WHERE m.project_id = p.id) AS milestone_count
     FROM projects p
     WHERE p.id = $1 AND p.organization_id = $2`,
    [id, organizationId],
  )
  if (!result.rows[0]) return undefined
  return { ...mapProject(result.rows[0]), milestoneCount: Number(result.rows[0].milestone_count) }
}

export async function getProjectBySlug(db: Db, organizationId: string, slug: string): Promise<Project | undefined> {
  const result = await db.query('SELECT * FROM projects WHERE organization_id = $1 AND slug = $2', [
    organizationId,
    slug,
  ])
  return result.rows[0] ? mapProject(result.rows[0]) : undefined
}

export async function insertMilestone(
  db: Db,
  input: {
    projectId: string
    title: string
    description: string
    status: MilestoneStatus
    position: number
    dueAt?: string
    completedAt?: string
  },
): Promise<Milestone> {
  const result = await db.query(
    `INSERT INTO project_milestones (project_id, title, description, status, position, due_at, completed_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     RETURNING *`,
    [
      input.projectId,
      input.title,
      input.description,
      input.status,
      input.position,
      input.dueAt ?? null,
      input.completedAt ?? null,
    ],
  )
  return mapMilestone(result.rows[0])
}

export async function listMilestonesForProject(db: Db, projectId: string): Promise<Milestone[]> {
  const result = await db.query(
    `SELECT * FROM project_milestones
     WHERE project_id = $1
     ORDER BY position ASC, created_at ASC`,
    [projectId],
  )
  return result.rows.map(mapMilestone)
}
