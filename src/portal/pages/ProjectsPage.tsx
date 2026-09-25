import { PageMeta } from '../../components/seo/PageMeta.tsx'
import { listProjects } from '../api/resources.ts'
import { useClientAuth } from '../auth/ClientAuthContext.ts'
import { EmptyState } from '../components/EmptyState.tsx'
import { ErrorState } from '../components/ErrorState.tsx'
import { LoadingState } from '../components/LoadingState.tsx'
import { ProjectList } from '../components/ProjectList.tsx'
import { usePortalQuery } from '../hooks/usePortalQuery.ts'

export function ProjectsPage() {
  const { session, scopeKey } = useClientAuth()
  const query = usePortalQuery(`projects:${scopeKey}`, async () => (await listProjects()).data, (rows) => rows.length === 0)

  return (
    <section className="portal-page">
      <PageMeta path="/portal/projects" />
      <p className="portal-kicker">Projects</p>
      <h1>Projects</h1>
      <p className="portal-lede">Client-visible work for the active organization.</p>
      {!session?.activeOrganization ? (
        <EmptyState title="No organization selected" body="Choose an organization to see its projects." />
      ) : query.status === 'loading' ? (
        <LoadingState label="Loading projects" />
      ) : query.status === 'error' ? (
        <ErrorState message={query.error ?? 'Projects could not be loaded.'} onRetry={query.reload} />
      ) : query.status === 'empty' || !query.data ? (
        <EmptyState title="No projects yet" body="There are no client-visible projects for this organization." />
      ) : (
        <ProjectList projects={query.data} />
      )}
    </section>
  )
}
