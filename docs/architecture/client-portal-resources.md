# Client portal resources (P7)

P7 is the first client-visible business resource layer. It is not the Client Portal UI, file storage, Agency OS, or a CRM projection.

Identity and membership remain P6. Ownership remains P5E: every client-visible row belongs to one `organizations` record.

```
ClientSession
    ↓
ClientUser
    ↓
client_user_organizations
    ↓
requireClientPermission
    ↓
active organization
    ↓
SQL filter organization_id = active organization
    ↓
client DTO
```

`/client/auth/me` metadata is not a grant. Query and body `organizationId` values are rejected by `.strict()` schemas or ignored because handlers never read them.

## Chosen relationships

`Project → Organization` is the only CRM-adjacent link. Projects are not attached to leads, companies, or inquiries. Those remain staff CRM objects.

Milestones inherit organization through the project. Messages inherit organization through the conversation. Documents carry `organization_id` because they may exist without a project.

`ON DELETE RESTRICT` is used for organization, project, conversation, and document parents so client-visible records are not silently removed.

## Project

`projects`: `organization_id` NOT NULL, unique `(organization_id, slug)`, status `PLANNED | ACTIVE | ON_HOLD | COMPLETED | CANCELLED`.

Clients may only `GET /client/projects` and `GET /client/projects/:id`. Creation is agency-side (`npm run portal:create-project` or the internal service).

Client DTO: `id`, `name`, `slug`, `description`, `status`, `createdAt`, `updatedAt`, `milestoneCount`.

## Milestone

`project_milestones` belong to one project. Status `PLANNED | ACTIVE | COMPLETED | CANCELLED`. Ordered by `position`.

`GET /client/projects/:id/milestones` returns 404 if the project is outside the active organization.

## Document metadata

`client_documents` are metadata only. Default visibility is `INTERNAL`. Clients see a row only when `visibility = CLIENT` and `status = AVAILABLE`.

`storage_key` is an opaque future-storage reference. It is never returned. There is no S3/R2/local upload in this phase.

Client DTO: `id`, `projectId`, `name`, `description`, `mimeType`, `sizeBytes`, `status`, `createdAt`, `updatedAt`.

Optional `?projectId=` filters inside the active organization. A project from another organization matches nothing.

## Conversations and messages

`client_conversations` belong to one organization. `client_messages` belong to one conversation.

`sender_type` is `CLIENT` or `STAFF`. The authenticated client is the only allowed sender on `POST .../messages`. `senderType`, `senderId`, and `organizationId` are rejected by the message schema.

Client message DTO omits `senderId` so staff UUIDs are not enumerated.

VIEWER can read messages. MEMBER and ADMIN can create conversations and messages.

## Permissions

| Permission | VIEWER | MEMBER | ADMIN |
| --- | --- | --- | --- |
| `portal.projects.read` | ✓ | ✓ | ✓ |
| `portal.documents.read` | ✓ | ✓ | ✓ |
| `portal.messages.read` | ✓ | ✓ | ✓ |
| `portal.messages.create` | | ✓ | ✓ |

No project/document write permissions. No staff or CRM permissions.

## IDOR

Object reads and nested writes that fall outside the active organization return **404**. Missing permission returns **403**. Missing session returns **401**.

## Pagination

List endpoints use `page` and `limit` (default 20, max 100), matching the staff directory. Ordering is server-fixed: projects and conversations by `updated_at DESC`, documents by `created_at DESC`, messages by `created_at ASC`.

## Future file storage

A later phase may resolve `storage_key` through a storage adapter and issue downloads. P7 does not implement providers, uploads, or presigned URLs.

## Future portal UI

A later phase may render these DTOs. It must not treat the browser as an authorization source.
