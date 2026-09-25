# File storage and document delivery (P8)

P8 adds a private storage layer and authorized document download to the Client Portal API. It is not the Client Portal UI, a public CDN, or a deployed cloud bucket.

```
ClientSession
    ↓
requireClientAuth
    ↓
portal.documents.read
    ↓
active organization
    ↓
client_documents (organization + visibility=CLIENT + status=AVAILABLE)
    ↓
StorageProvider.getObject(storage_key)
    ↓
streamed download
```

The database is authoritative. A storage object is never independently downloadable.

## Storage abstraction

`StorageProvider` is independent of any vendor:

- `putObject`
- `headObject`
- `getObject` (readable stream)
- `deleteObject`
- `listKeys` (maintenance only)

Business code depends on this interface, not on S3, R2, GCS, Azure Blob, or a filesystem path.

## Provider strategy

| Provider | When |
| --- | --- |
| `memory` | Tests. Default when `NODE_ENV=test`. |
| `local` | Local development. Files go under `.local/document-storage` (gitignored). |
| Future private object store | Production. Not wired in this phase. |

`memory` is refused in production. `local` is **not** production object storage. Production `createStorageProvider` refuses local unless `STORAGE_ALLOW_LOCAL=true` (emergency only).

Required production controls when a private bucket adapter is later wired:

- private bucket / no anonymous object ACL
- encryption at rest
- TLS in transit
- least-privilege service credentials
- credential rotation
- lifecycle / retention
- logging / monitoring
- backup / recovery

Those controls are documented here. They are not claimed as implemented.

Environment placeholders (do not commit secrets): `STORAGE_BUCKET`, `STORAGE_REGION`, `STORAGE_ENDPOINT`, `STORAGE_ACCESS_KEY`, `STORAGE_SECRET_KEY`.

## Object keys

Keys are generated, never taken from a filename or client field:

`organizations/{organizationId}/documents/{documentId}/{generatedObjectId}`

Path traversal, absolute paths, Windows drive letters, and non-UUID segments are rejected. Clients never see `storage_key`.

## Private storage

Objects are not placed under `public/`, `dist/`, or `static/`. The API never returns bucket URLs, signed URLs, or credentials. Downloads are **server-streamed** after authorization. Signed URLs were not used so local/test adapters stay honest and credentials never leave the process.

## Download

`GET /api/v1/client/documents/:id/download`

Requires the P6/P7 chain plus `visibility = CLIENT` and `status = AVAILABLE`. INTERNAL and WITHDRAWN rows return **404**. Cross-organization IDs return **404**. Missing permission returns **403**. Missing session returns **401**. Storage failures after authorization return **503** `STORAGE_UNAVAILABLE` without storage internals.

Headers: `Content-Type` from validated metadata, `Content-Length`, `Content-Disposition: attachment`, `X-Content-Type-Options: nosniff`, `Cache-Control: no-store`. Filenames are sanitized against CRLF and path injection.

Query parameters such as `storageKey`, `bucket`, `organizationId`, or `expiration` are rejected.

List endpoints do not call storage (no N+1).

## Upload

Clients cannot upload. `portal.documents.read` is unchanged. There is no `portal.documents.upload`.

Agency ingest is an internal service plus:

```bash
npm run portal:store-document -- --organization-slug org-a --file ./brief.pdf --name 'Q2 brief' --visibility CLIENT
```

Sequence: validate → allocate document id and opaque key → put object → head/verify size → persist metadata as `AVAILABLE`. If storage verify fails, no row is written. If the database insert fails, the object is deleted when possible. That leftover window is the only orphan case; `npm run portal:cleanup-storage` removes objects that are not referenced by `client_documents`. INTERNAL documents are not orphans.

Default visibility remains **INTERNAL**.

## Validation

Allowlist (magic bytes + extension + declared MIME):

- `application/pdf`
- `image/png`, `image/jpeg`
- `text/plain`, `text/csv`
- Office Open XML (`docx`, `xlsx`, `pptx`)

Rejected: HTML, JavaScript, SVG, executables, and other server-side/script types. `Content-Type` alone is not trusted. SHA-256 is stored as `content_sha256` and is not returned to clients.

Maximum size: `STORAGE_MAX_BYTES` (default 10 MiB, cap 50 MiB). The CLI stats the file before reading it.

## Lifecycle

P7 visibility and status are unchanged:

- visibility: `INTERNAL` | `CLIENT`
- status: `AVAILABLE` | `WITHDRAWN`

No separate storage-state machine. A document is written only after a successful put+head. Withdrawal denies download even if the object remains.

## Logging

`DOCUMENT_DOWNLOAD_AUTHORIZED`, `DOCUMENT_DOWNLOAD_DENIED`, `DOCUMENT_DOWNLOAD_FAILED`, `DOCUMENT_UPLOAD_COMPLETED`, `DOCUMENT_UPLOAD_FAILED`, `DOCUMENT_WITHDRAWN`.

No credentials, tokens, signed URLs, or storage keys.
