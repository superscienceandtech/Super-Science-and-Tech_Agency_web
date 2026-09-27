# Support and notification API security (P13)

These endpoints add support tickets and in-app notifications. They do not send email, SMS or push
messages, and there is no WebSocket or polling endpoint.

## Staff endpoints (`/api/v1/staff/...`)

These routes require the `sst_staff_session` cookie and an ACTIVE staff user. Mutations also pass the
origin/CSRF check (403 `ORIGIN_NOT_ALLOWED`).

| Method and path | Permission |
| --- | --- |
| `GET /support/tickets` | `support.tickets.read` |
| `POST /support/tickets` | `support.tickets.create` |
| `GET /support/tickets/:id`, `GET /support/tickets/:id/messages` | `support.tickets.read` |
| `POST /support/tickets/:id/messages` | `support.tickets.reply` |
| `PATCH /support/tickets/:id/status`, `/priority`, `/category` | `support.tickets.update` |
| `GET /support/tickets/:id/assignees`, `PATCH /support/tickets/:id/assignment` | `support.tickets.assign` |
| `GET /notifications`, `GET /notifications/:id`, `POST /notifications/:id/read`, `POST /notifications/read-all` | staff session only |
| `GET /notification-preferences`, `PATCH /notification-preferences` | staff session only |

List filters: `status`, `priority`, `category`, `assignee` (`me`, `unassigned` or a staff UUID), `q`,
`organizationId`, `page`, `limit` (at most 100). Unknown query keys return 400.

### Role matrix

| Role | Support permissions |
| --- | --- |
| VIEWER | read |
| STAFF | read, reply |
| SALES | none |
| MANAGER | read, create, update, assign, reply |
| ADMIN | read, create, update, assign, reply |

A role only grants actions. Which tickets a user sees always depends on organization membership, and
ADMIN does not mean "all organizations". A test asserts that the database grants for `support.*` equal
the code matrix.

## Client endpoints (`/api/v1/client/...`)

These routes require the `sst_client_session` cookie and an active organization selection.

| Method and path | Permission | Roles |
| --- | --- | --- |
| `GET /support/tickets`, `GET /support/tickets/:number`, `GET /support/tickets/:number/messages` | `portal.support.read` | viewer, member, admin |
| `POST /support/tickets` | `portal.support.create` | member, admin |
| `POST /support/tickets/:number/messages` | `portal.support.reply` | member, admin |
| `PATCH /support/tickets/:number/status` (CLOSED, or OPEN from RESOLVED) | `portal.support.update` | admin |
| `GET/POST /notifications...`, `GET/PATCH /notification-preferences` | client session only | all |

Client create and reply share a per-IP, per-path rate limit (30 per 15 minutes by default).

Client support keys (`portal.support.*`) are separate from staff keys (`support.tickets.*`). Tests check
that no client permission starts with `support.` and no staff permission starts with `portal.`.

## Identity and body rules

- Request bodies never carry identity. Organization, sender, creator, recipient and owner always come
  from the session.
- Strict schemas reject unknown fields with 400. That includes `organizationId`, `senderType`,
  `senderId`, `createdByStaffUserId`, `status` on create, `clientUserId`, `staffUserId` and `recipientType`.
- The only time staff name an organization is `POST /staff/support/tickets`, and it must be one of
  their ACTIVE memberships (otherwise 400). Staff with one membership may omit it.
- Clients may choose LOW, NORMAL or HIGH priority. URGENT is a staff triage decision.
- Subjects are 1–200 characters and messages 1–10,000, trimmed. Empty or oversized values return 400.
- Assignees must be ACTIVE staff with a membership in the ticket's ACTIVE organization and
  `support.tickets.read`. Anyone else, including staff from another organization, returns 400.

## Isolation

- **Client → another organization.** Ticket queries always include the session's active organization.
  A number from another organization returns 404, the same as a number that does not exist.
- **Staff → another organization.** Ticket queries include `organization_id = ANY(active memberships)`.
  An `organizationId` filter outside that set matches nothing, so it cannot widen the scope.
- **Session boundaries.** A client session calling `/staff/*` gets 401. A staff session calling
  `/client/*` gets 401. With both cookies present, each API still resolves only its own identity.
- **Notification A → user B.** Every notification query filters by recipient type, the user's own id,
  the organization scope and the categories the user can read. Another user's notification id returns
  404 on read and mark-as-read.
- **Disabled users and organizations.** A disabled user's sessions stop working. A disabled
  organization drops out of staff scope and client selection. Neither receives new notifications.
- **Ticket A → ticket B.** Staff routes use UUIDs and client routes use ticket numbers. Both are checked
  against the scope inside the query that locks the row.

## DTOs

- Client tickets are keyed by number and contain no UUIDs, organization id, assignee or staff identity.
  Staff messages show the sender as "Support team". `openedBy` is the client's name or "Support team".
- Client notifications expose `id`, type, category, title, body, timestamps and `ticketNumber`. There
  is no organization id or ticket UUID.
- Staff DTOs include organization name, creator, assignee and `allowedStatuses`.

## Audit

The following actions are written to `security_audit_events` in the same transaction as the change,
with `resource_type = 'support_ticket'`:

- `SUPPORT_TICKET_CREATED`
- `SUPPORT_TICKET_STATUS_CHANGED` (including automatic changes caused by replies, with `reason: 'reply'`)
- `SUPPORT_TICKET_PRIORITY_CHANGED`
- `SUPPORT_TICKET_CATEGORY_CHANGED`
- `SUPPORT_TICKET_ASSIGNED`
- `SUPPORT_TICKET_UNASSIGNED`
- `SUPPORT_TICKET_MESSAGE_CREATED`

Metadata holds ticket numbers, statuses, priorities, categories, message ids and assignee ids. It never
holds subjects, message bodies or secrets, and a test scans every support audit row to check this. If
the audit write fails, the transaction rolls back and the API returns 503.

## Errors

The API uses the standard error envelope (`{ error: { code, message } }`) with no stack traces:

- 400 validation, including malformed UUIDs and ticket numbers
- 401 no session or the wrong kind of session
- 403 missing permission, or a cross-origin mutation
- 404 not found or out of scope
- 409 invalid transition, or a change to a closed ticket
- 429 rate limit
- 503 audit unavailable
