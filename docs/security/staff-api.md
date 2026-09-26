# Staff API limitation

Staff CRM routes are for internal use. They require staff authentication **and** an explicit permission. They remain disabled by default in production.

See [authentication.md](authentication.md) and [authorization.md](authorization.md). The staff operations UI is [the staff workspace](../architecture/staff-workspace.md). It uses `sst_staff_session` only. A client session cookie does not authorize these routes.

## Current status

These routes exist so the CRM domain can be exercised:

| Route | Permission |
| --- | --- |
| `GET /api/v1/leads` | `crm.leads.read` |
| `POST /api/v1/leads` | `crm.leads.create` |
| `GET /api/v1/leads/:id` | `crm.leads.read` |
| `PATCH /api/v1/leads/:id` | `crm.leads.update` |
| `GET /api/v1/leads/:id/assignees` | `crm.leads.assign` |
| `PATCH /api/v1/leads/:id/assignment` | `crm.leads.assign` |
| `GET/POST /api/v1/leads/:id/activities` | `crm.activities.read` / `crm.activities.create` |
| `GET /api/v1/activities` | `crm.activities.read` |
| `GET/POST /api/v1/companies` | `crm.companies.read` / `crm.companies.create` |
| `GET /api/v1/companies/:id` | `crm.companies.read` |
| `GET/POST /api/v1/contacts` | `crm.contacts.read` / `crm.contacts.create` |
| `GET /api/v1/contacts/:id` | `crm.contacts.read` |
| `GET /api/v1/staff/dashboard/summary` | `crm.leads.read` (company, contact and activity figures need their own read permission) |
| `GET /api/v1/staff/organizations` | staff session only; returns the caller's own memberships |

When `STAFF_ROUTES_ENABLED` is true, each of those routes requires `requireStaffAuth` and, where listed, `requirePermission`. Unauthenticated calls return `401 UNAUTHENTICATED`. Authenticated calls without the permission return `403 FORBIDDEN`. Mutating routes also reject requests whose `Origin` is not allowed (`403 ORIGIN_NOT_ALLOWED`).

`crm.leads.assign` is granted to `SALES`, `MANAGER` and `ADMIN` only. `VIEWER` and `STAFF` do not receive it.

## Organization scope

Scope comes from the caller's `ACTIVE` memberships in `ACTIVE` organizations. A record is visible when its `organization_id` is null (unassigned intake) or in that set. The `ADMIN` role does not add organizations.

`organizationId` on a list or on the dashboard narrows the result. It never widens it:

- `unassigned` selects only records with no organization.
- A member organization selects that organization.
- Any other organization returns an empty page with `total: 0`.

A detail request for a record outside scope returns `404 NOT_FOUND`, the same as a missing id. The activity feed is scoped through the lead's organization.

## Query limits

- `page` is 1–10000. `limit` is 1–100 and defaults to 20. `limit=999999999` returns `400`.
- `q` is at most 100 characters. It is NFKC-normalized, control characters are removed, and it is matched with a bound `ILIKE` parameter whose `%`, `_` and `\` are escaped. Search text is never concatenated into SQL.
- Dates are `YYYY-MM-DD`. A start after the end returns `400`.
- Unknown query parameters return `400` with "The query parameters are invalid."
- Lists return `{ data, meta: { page, limit, total } }`. `total` is a real `COUNT(*)` over the same scoped filter.

## Lead assignment

`PATCH /leads/:id/assignment` takes `{ "ownerId": "<staff id>" | null }`. The owner must be an `ACTIVE` staff user with `crm.leads.read`. For an organization lead, the owner needs an active membership in that organization. For unassigned intake, the owner must be the caller or share an active organization with the caller. When the caller has no organizations, the owner must be the caller or another staff user with no organizations. Anything else returns `400`. The lead must be in the caller's scope, or the route returns `404`.

`ownerId` is not accepted on lead create or on `PATCH /leads/:id`. `createdBy` is not accepted on activity create. The server records the actor.

## Audit events

Each event is written to `security_audit_events` after the change, in the same request. It is not in the same database transaction. If the audit write fails, the failure is logged and the request returns `503 AUDIT_UNAVAILABLE`, even though the change itself may already be saved. Metadata is sanitized and never contains passwords, session tokens, reset tokens, MFA secrets or credentials.

| Action | When |
| --- | --- |
| `LEAD_CREATED` | Staff creates a lead |
| `LEAD_STATUS_CHANGED` | Status changes (records from and to) |
| `LEAD_ASSIGNED` | Owner changes, including unassignment (records previous and new owner id) |
| `COMPANY_CREATED` | Staff creates a company |
| `CONTACT_CREATED` | Staff creates a contact |
| `ACTIVITY_CREATED` | Staff adds a lead activity |
| `STAFF_ROLE_ASSIGNED` / `STAFF_ROLE_REMOVED` | Role changed through the staff API |
| `STAFF_DISABLED` / `STAFF_ENABLED` | Account status changed |

## Errors

| Status | Code | Meaning |
| --- | --- | --- |
| 400 | `VALIDATION_ERROR` | Body or query failed validation |
| 401 | `UNAUTHENTICATED` | No valid staff session |
| 403 | `FORBIDDEN` / `ORIGIN_NOT_ALLOWED` | Missing permission, or a mutating request from a disallowed origin |
| 404 | `NOT_FOUND` | Missing, or outside the caller's scope |
| 409 | `CONFLICT` | Unique constraint, such as a duplicate contact email in the same scope |
| 429 | `RATE_LIMITED` | Rate limit reached |
| 500 | `INTERNAL_ERROR` | Generic message only |
| 503 | `DATABASE_UNAVAILABLE` / `AUDIT_UNAVAILABLE` | Generic message only |

A 500 always says "An unexpected error occurred." Responses never include SQL, stack traces, filesystem paths, storage credentials or connection details.

When staff routes are disabled, those paths return the same `NOT_FOUND` contract as any unknown route.

Public routes:

- `GET /health`
- `GET /api/v1/health`
- `POST /api/v1/project-inquiries`
- `POST /api/v1/auth/login`
- `POST /api/v1/auth/logout`
- `GET /api/v1/auth/me` (401 without a session)
- `POST /api/v1/client/auth/login`
- `POST /api/v1/client/auth/logout`
- `GET /api/v1/client/auth/me` (401 without a client session)

See [authentication.md](authentication.md).

## Why public exposure is still unsafe

Authentication proves a staff user signed in. Authorization decides which operations they may perform. Organization membership decides which tenant rows they may see. If the staff API is reachable on the public internet, a stolen staff credential is still a serious incident, scoped to that user's permissions and memberships.

Binding the process to `127.0.0.1` still reduces the network path. It is not a substitute for authorization.

## Current controls

1. `API_HOST` defaults to `127.0.0.1`.
2. `STAFF_ROUTES_ENABLED` defaults to `true` in development and test, and `false` in production.
3. Production refuses to start if staff routes are enabled and `API_HOST` is not a loopback address.
4. When staff routes are disabled, those paths return `NOT_FOUND`.
5. When staff routes are enabled, they require an active session, an `ACTIVE` staff user, and the matching permission.
6. A startup warning is logged when staff routes are enabled.

## Required future work (not in this phase)

1. **Audit coverage** — CRM creates, lead status and assignment, and staff role and status changes are audited. Company and contact edits do not exist yet, so they are not audited.
2. **Staff password reset and MFA** — not implemented.
3. **Client Portal identities** — staff membership is not a client login.

Organization / IDOR scoping for staff CRM records is in [data-ownership.md](../architecture/data-ownership.md).

Do not reverse-proxy `/api/v1/leads`, `/companies`, or `/contacts` to the public internet.

## Local use

Keep `STAFF_ROUTES_ENABLED=true` and `API_HOST=127.0.0.1` for local development. Create a staff user with `npm run staff:create` and assign a role with `staff:assign-role`. Staff directory and lifecycle APIs are documented in [staff-management.md](staff-management.md). Do not publish that port.
