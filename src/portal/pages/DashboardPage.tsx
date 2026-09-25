import { Link } from 'react-router'
import { PageMeta } from '../../components/seo/PageMeta.tsx'
import { listConversations, listDocuments, listProjects } from '../api/resources.ts'
import { useClientAuth } from '../auth/ClientAuthContext.ts'
import { EmptyState } from '../components/EmptyState.tsx'
import { ErrorState } from '../components/ErrorState.tsx'
import { LoadingState } from '../components/LoadingState.tsx'
import { StatusBadge } from '../components/StatusBadge.tsx'
import { usePortalQuery } from '../hooks/usePortalQuery.ts'
import { formatDate, projectStatusLabel } from '../lib/format.ts'
import type { Conversation, ClientDocument, PageMeta as ListMeta, Project } from '../types.ts'

type DashboardData = {
  projects: Project[]
  projectTotal: number
  documents: ClientDocument[]
  documentTotal: number
  conversations: Conversation[]
  conversationTotal: number
}

async function loadDashboard(): Promise<DashboardData> {
  const [projects, documents, conversations] = await Promise.all([
    listProjects(),
    listDocuments(),
    listConversations(),
  ])
  return {
    projects: projects.data.slice(0, 4),
    projectTotal: projects.meta.total,
    documents: documents.data.slice(0, 4),
    documentTotal: documents.meta.total,
    conversations: conversations.data.slice(0, 4),
    conversationTotal: conversations.meta.total,
  }
}

function isEmpty(data: DashboardData) {
  return data.projectTotal === 0 && data.documentTotal === 0 && data.conversationTotal === 0
}

function metaLabel(meta: Pick<ListMeta, 'total'>, noun: string) {
  return `${meta.total} ${noun}${meta.total === 1 ? '' : 's'}`
}

export function DashboardPage() {
  const { session, scopeKey } = useClientAuth()
  const query = usePortalQuery(`dashboard:${scopeKey}`, loadDashboard, isEmpty)

  return (
    <section className="portal-page">
      <PageMeta path="/portal" />
      <p className="portal-kicker">Dashboard</p>
      <h1>Workspace overview</h1>
      <p className="portal-lede">
        {session?.activeOrganization
          ? `Showing records for ${session.activeOrganization.name}.`
          : 'Select an organization to load workspace records.'}
      </p>
      {!session?.activeOrganization ? (
        <EmptyState title="No organization selected" body="Choose an organization in the sidebar to view projects, documents and messages." />
      ) : query.status === 'loading' ? (
        <LoadingState label="Loading workspace" />
      ) : query.status === 'error' ? (
        <ErrorState message={query.error ?? 'The dashboard could not be loaded.'} onRetry={query.reload} />
      ) : query.status === 'empty' || !query.data ? (
        <EmptyState title="Nothing to show yet" body="There are no client-visible projects, documents or conversations for this organization." />
      ) : (
        <div className="portal-grid">
          <article className="portal-panel">
            <header>
              <h2>Projects</h2>
              <p>{metaLabel({ total: query.data.projectTotal }, 'project')}</p>
            </header>
            {query.data.projects.length === 0 ? (
              <p>No projects yet.</p>
            ) : (
              <ul>
                {query.data.projects.map((project) => (
                  <li key={project.id}>
                    <Link to={`/portal/projects/${project.id}`}>{project.name}</Link>
                    <StatusBadge label={projectStatusLabel(project.status)} tone={project.status === 'ACTIVE' ? 'active' : 'neutral'} />
                    <span>Updated {formatDate(project.updatedAt)}</span>
                  </li>
                ))}
              </ul>
            )}
            <Link to="/portal/projects">View projects</Link>
          </article>
          <article className="portal-panel">
            <header>
              <h2>Documents</h2>
              <p>{metaLabel({ total: query.data.documentTotal }, 'document')}</p>
            </header>
            {query.data.documents.length === 0 ? (
              <p>No client-visible documents.</p>
            ) : (
              <ul>
                {query.data.documents.map((document) => (
                  <li key={document.id}>
                    <Link to="/portal/documents">{document.name}</Link>
                    <span>{formatDate(document.createdAt)}</span>
                  </li>
                ))}
              </ul>
            )}
            <Link to="/portal/documents">View documents</Link>
          </article>
          <article className="portal-panel">
            <header>
              <h2>Messages</h2>
              <p>{metaLabel({ total: query.data.conversationTotal }, 'conversation')}</p>
            </header>
            {query.data.conversations.length === 0 ? (
              <p>No conversations yet.</p>
            ) : (
              <ul>
                {query.data.conversations.map((conversation) => (
                  <li key={conversation.id}>
                    <Link to={`/portal/messages/${conversation.id}`}>{conversation.subject}</Link>
                    <span>Updated {formatDate(conversation.updatedAt)}</span>
                  </li>
                ))}
              </ul>
            )}
            <Link to="/portal/messages">View messages</Link>
          </article>
        </div>
      )}
    </section>
  )
}
