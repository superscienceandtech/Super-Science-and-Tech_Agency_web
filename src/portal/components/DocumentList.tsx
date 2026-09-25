import type { ClientDocument } from '../types.ts'
import { formatBytes, formatDate, formatMime } from '../lib/format.ts'

type DocumentListProps = {
  documents: ClientDocument[]
  downloadingId: string | null
  onDownload: (document: ClientDocument) => void
}

export function DocumentList({ documents, downloadingId, onDownload }: DocumentListProps) {
  return (
    <ul className="portal-table" aria-label="Documents">
      {documents.map((document) => (
        <li key={document.id} className="portal-row">
          <div>
            <h2>{document.name}</h2>
            {document.description ? <p>{document.description}</p> : null}
            <p className="portal-meta">
              {formatMime(document.mimeType)} · {formatBytes(document.sizeBytes)} · {formatDate(document.createdAt)}
            </p>
          </div>
          <button
            className="button button-small"
            type="button"
            disabled={downloadingId === document.id}
            aria-busy={downloadingId === document.id}
            onClick={() => onDownload(document)}
          >
            {downloadingId === document.id ? 'Preparing…' : 'Download'}
          </button>
        </li>
      ))}
    </ul>
  )
}
