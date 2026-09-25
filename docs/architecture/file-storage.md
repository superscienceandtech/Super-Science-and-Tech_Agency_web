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
| `memory` | Tests only. Default when `NODE_ENV=test`. Refused in production. |
| `local` | Development only. Files go under `.local/document-storage` (gitignored). |
| `s3` | Production private object storage. Default when `NODE_ENV=production`. |

`S3StorageProvider` signs requests with AWS Signature Version 4 and talks to a private HTTPS endpoint (AWS S3 or an S3-compatible private endpoint). It does not create public ACLs, return signed URLs, or accept client-supplied keys. Production startup fails when `STORAGE_BUCKET`, `STORAGE_REGION`, `STORAGE_ACCESS_KEY`, or `STORAGE_SECRET_KEY` is missing. There is no fallback to memory or local storage. `STORAGE_ALLOW_LOCAL=true` remains an explicit emergency override only.

This adapter is implemented. A production bucket has not been provisioned or deployed in this repository.

Required production controls for the private bucket:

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

`POST /api/v1/client/documents` accepts one multipart file named `file` for the active organization. It requires `portal.documents.upload`, which `CLIENT_MEMBER` and `CLIENT_ADMIN` have. `CLIENT_VIEWER` does not.

The server derives the client, organization, storage key, and visibility (`CLIENT`). A client-supplied `organizationId`, `senderId`, `storageKey`, `bucket`, `visibility`, `status`, or `owner` field is rejected. Validation covers extension, declared MIME, magic bytes, empty files, and the configured size limit. If the database insert fails, the stored object is deleted when possible. The response is the public document DTO and does not include a storage key.

Agency ingest remains an internal service plus:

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
