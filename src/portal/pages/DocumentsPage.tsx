import { useState } from 'react'
import { PageMeta } from '../../components/seo/PageMeta.tsx'
import { downloadDocument, listDocuments } from '../api/resources.ts'
import { useClientAuth } from '../auth/ClientAuthContext.ts'
import { EmptyState } from '../components/EmptyState.tsx'
import { ErrorState } from '../components/ErrorState.tsx'
import { LoadingState } from '../components/LoadingState.tsx'
import { usePortalQuery } from '../hooks/usePortalQuery.ts'
import { downloadBlob } from '../lib/download.ts'
import { PortalApiError, userSafeError } from '../lib/errors.ts'
import { DocumentList } from '../components/DocumentList.tsx'
import { DocumentUpload } from '../components/DocumentUpload.tsx'
import { canUploadDocuments } from '../lib/permissions.ts'
import type { ClientDocument } from '../types.ts'

export function DocumentsPage() {
  const { session, scopeKey, handleUnauthorized } = useClientAuth()
  const query = usePortalQuery(
    `documents:${scopeKey}`,
    async () => (await listDocuments()).data,
    (rows) => rows.length === 0,
  )
  const [downloadingId, setDownloadingId] = useState<string | null>(null)
  const [downloadError, setDownloadError] = useState<string | null>(null)

  const onDownload = async (document: ClientDocument) => {
    if (downloadingId) return
    setDownloadingId(document.id)
    setDownloadError(null)
    try {
      const blob = await downloadDocument(document.id)
      downloadBlob(blob, document.name)
    } catch (caught) {
      if (caught instanceof PortalApiError && caught.status === 401) handleUnauthorized()
      else setDownloadError(userSafeError(caught))
    } finally {
      setDownloadingId(null)
    }
  }

  return (
    <section className="portal-page">
      <PageMeta path="/portal/documents" />
      <p className="portal-kicker">Documents</p>
      <h1>Documents</h1>
      <p className="portal-lede">Files shared with this organization. Downloads are authorized by the server.</p>
      {canUploadDocuments(session) ? <DocumentUpload onUploaded={query.reload} /> : null}
      {downloadError ? (
        <p className="portal-inline-error" role="alert">
          {downloadError}
        </p>
      ) : null}
      {!session?.activeOrganization ? (
        <EmptyState title="No organization selected" body="Choose an organization to see its documents." />
      ) : query.status === 'loading' ? (
        <LoadingState label="Loading documents" />
      ) : query.status === 'error' ? (
        <ErrorState message={query.error ?? 'Documents could not be loaded.'} onRetry={query.reload} />
      ) : query.status === 'empty' || !query.data ? (
        <EmptyState title="No client-visible documents" body="There are no documents available to download for this organization." />
      ) : (
        <DocumentList documents={query.data} downloadingId={downloadingId} onDownload={(document) => void onDownload(document)} />
      )}
    </section>
  )
}
