import { Link, useParams } from 'react-router'
import { PageMeta } from '../../components/seo/PageMeta.tsx'
import { getProject, listMilestones } from '../api/resources.ts'
import { useClientAuth } from '../auth/ClientAuthContext.ts'
import { EmptyState } from '../components/EmptyState.tsx'
import { ErrorState } from '../components/ErrorState.tsx'
import { LoadingState } from '../components/LoadingState.tsx'
import { StatusBadge } from '../components/StatusBadge.tsx'
import { usePortalQuery } from '../hooks/usePortalQuery.ts'
import { formatDate, milestoneStatusLabel, projectStatusLabel } from '../lib/format.ts'
import type { Milestone } from '../types.ts'

function toneForMilestone(status: Milestone['status']) {
  if (status === 'COMPLETED') return 'done'
  if (status === 'ACTIVE') return 'active'
  if (status === 'CANCELLED') return 'stop'
  return 'neutral'
}

export function ProjectDetailPage() {
  const { id = '' } = useParams()
  const { session, scopeKey } = useClientAuth()
  const query = usePortalQuery(
    `project:${scopeKey}:${id}`,
    async () => ({
      project: await getProject(id),
      milestones: (await listMilestones(id)).data,
    }),
    () => false,
  )

  return (
    <section className="portal-page">
      <PageMeta path={`/portal/projects/${id}`} />
      <p className="portal-kicker">
        <Link to="/portal/projects">Projects</Link>
      </p>
      {!session?.activeOrganization ? (
        <EmptyState title="No organization selected" body="Choose an organization to view this project." />
      ) : query.status === 'loading' ? (
        <LoadingState label="Loading project" />
      ) : query.status === 'error' ? (
        <ErrorState message={query.error ?? 'This project is not available.'} onRetry={query.reload} />
      ) : !query.data ? (
        <EmptyState title="Project not available" body="This project is not available in the current organization." />
      ) : (
        <>
          <div className="portal-card-head">
            <h1>{query.data.project.name}</h1>
            <StatusBadge label={projectStatusLabel(query.data.project.status)} tone={query.data.project.status === 'ACTIVE' ? 'active' : 'neutral'} />
          </div>
          {query.data.project.description ? <p className="portal-lede">{query.data.project.description}</p> : null}
          <p className="portal-meta">Updated {formatDate(query.data.project.updatedAt)}</p>
          <h2>Milestones</h2>
          {query.data.milestones.length === 0 ? (
            <EmptyState title="No milestones yet" body="This project does not have client-visible milestones." />
          ) : (
            <ol className="portal-timeline">
              {query.data.milestones.map((milestone) => (
                <li key={milestone.id}>
                  <div className="portal-card-head">
                    <h3>{milestone.title}</h3>
                    <StatusBadge label={milestoneStatusLabel(milestone.status)} tone={toneForMilestone(milestone.status)} />
                  </div>
                  {milestone.description ? <p>{milestone.description}</p> : null}
                  <p className="portal-meta">
                    {milestone.dueAt ? `Due ${formatDate(milestone.dueAt)}` : 'No due date'}
                    {milestone.completedAt ? ` · Completed ${formatDate(milestone.completedAt)}` : ''}
                  </p>
                </li>
              ))}
            </ol>
          )}
        </>
      )}
    </section>
  )
}
