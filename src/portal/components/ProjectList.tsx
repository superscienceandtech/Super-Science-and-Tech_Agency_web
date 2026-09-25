import { Link } from 'react-router'
import { formatDate, projectStatusLabel } from '../lib/format.ts'
import type { Project } from '../types.ts'
import { StatusBadge } from './StatusBadge.tsx'

type ProjectListProps = {
  projects: Project[]
}

export function ProjectList({ projects }: ProjectListProps) {
  return (
    <ul className="portal-card-list">
      {projects.map((project) => (
        <li key={project.id} className="portal-card">
          <div className="portal-card-head">
            <h2>
              <Link to={`/portal/projects/${project.id}`}>{project.name}</Link>
            </h2>
            <StatusBadge label={projectStatusLabel(project.status)} tone={project.status === 'ACTIVE' ? 'active' : 'neutral'} />
          </div>
          {project.description ? <p>{project.description}</p> : null}
          <p className="portal-meta">
            Updated {formatDate(project.updatedAt)}
            {project.milestoneCount ? ` · ${project.milestoneCount} milestone${project.milestoneCount === 1 ? '' : 's'}` : ''}
          </p>
        </li>
      ))}
    </ul>
  )
}
