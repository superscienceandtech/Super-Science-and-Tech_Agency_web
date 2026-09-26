# Lead & CRM foundation (P4)

P4 is the first backend for Super Science and Tech. It is a modular monolith, not the full Agency OS, Client Portal, or sales platform.

```
Public website (Vite + React)
        │
        │  POST /api/v1/project-inquiries
        ▼
Express API  (/server)
        │
        ▼
CRM domain (inquiry → lead → activity)
        │
        ▼
PostgreSQL
```

Staff CRM routes exist so the domain can be exercised. They require staff authentication and an explicit permission when enabled. Do not expose this API to the public internet. The process binds to `127.0.0.1` by default. Production disables staff routes unless they are explicitly enabled on a loopback bind. Details: [docs/security/staff-api.md](../security/staff-api.md), [docs/security/authentication.md](../security/authentication.md), and [docs/security/authorization.md](../security/authorization.md).

## Entities implemented now

| Entity | Purpose |
| --- | --- |
| `Organization` | Tenant boundary. See [data-ownership.md](../architecture/data-ownership.md). |
| `ProjectInquiry` | Immutable-enough record of a website intake. Always stored first. |
| `Lead` | Qualification object. Created or reused from an inquiry. |
| `Company` | CRM account. Not the tenant. Created when an inquiry includes a company name. |
| `Contact` | Person. Matched by email within the same ownership scope. |
| `Activity` | NOTE, EMAIL, CALL, MEETING, STATUS_CHANGE on a lead. Inherits the lead's organization. |
| `StaffUser` | Internal operator. Email + Argon2id hash. Status `ACTIVE` or `DISABLED`. |
| `StaffSession` | Server-side session. Stores HMAC of the cookie token, expiry, and revocation. |
| `Role` / `Permission` | System RBAC. Assigned through `staff_user_roles`. |
| `staff_user_organizations` | Staff-to-organization membership. Separate from RBAC. |

## Identifiers and time

- Primary keys are UUID (`gen_random_uuid()`).
- All timestamps are `timestamptz`.
- `updated_at` is maintained by a trigger on companies, contacts, and leads.

## Contact email uniqueness

Contact email is unique per organization, plus once in the unassigned intake pool (`organization_id IS NULL`). Public intake only matches unassigned contacts. The same email may exist in two tenants.

`owner_id` on leads is a nullable foreign key to `staff_users` with `ON DELETE SET NULL` (migration `009`). It records who is responsible for the lead. It is not a tenant boundary. It is set only through `PATCH /api/v1/leads/:id/assignment`.

Activities store `actor_staff_user_id` when a staff user created them. Intake-created activities have no actor and are shown as "System".

## Lead lifecycle

This is an initial, extensible list — not a finished sales process:

`NEW → CONTACTED → QUALIFIED → DISCOVERY → PROPOSAL → WON | LOST`

These seven values are the only accepted statuses. P4 does not enforce transition rules. A second website inquiry from an email that already has an open (not WON/LOST) lead attaches to that lead and adds an activity.

## Inquiry flow

1. Browser validates the form.
2. If `VITE_INTAKE_ENDPOINT` is empty, the site still uses the honest mailto fallback: **Brief prepared / not yet sent**.
3. If the endpoint is set, the browser POSTs JSON (no file).
4. The API validates, rate-limits, and checks a honeypot plus an optional minimum form age.
5. A `ProjectInquiry` is stored, then a `Lead` is created or reused.
6. The website says **Your project inquiry has been received.** only after HTTP 2xx.

Attachments are not stored. If the visitor selected a file, the success copy says it was not transmitted.

## API

Base: `/api/v1`

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/health` | Process + database ping |
| GET | `/api/v1/health` | Same contract |
| POST | `/api/v1/project-inquiries` | Public intake |
| POST | `/api/v1/auth/login` | Public. Sets HttpOnly session cookie. |
| POST | `/api/v1/auth/logout` | Public. Revokes session if present. |
| GET | `/api/v1/auth/me` | Staff session required |
| POST | `/api/v1/client/auth/login` | Public client login. Separate cookie. |
| POST | `/api/v1/client/auth/logout` | Revokes the client session only |
| GET | `/api/v1/client/auth/me` | Client session required |
| POST | `/api/v1/client/auth/organization` | Select active client organization |
| GET | `/api/v1/client/profile` | `portal.profile.read` |
| GET | `/api/v1/client/organizations` | `portal.organizations.read` |
| GET | `/api/v1/client/projects` | `portal.projects.read` |
| GET | `/api/v1/client/projects/:id` | `portal.projects.read` |
| GET | `/api/v1/client/projects/:id/milestones` | `portal.projects.read` |
| GET | `/api/v1/client/documents` | `portal.documents.read` |
| GET | `/api/v1/client/documents/:id` | `portal.documents.read` |
| GET | `/api/v1/client/documents/:id/download` | Streamed file after organization + visibility checks |
| GET | `/api/v1/client/messages/conversations` | `portal.messages.read` |
| POST | `/api/v1/client/messages/conversations` | `portal.messages.create` |
| GET | `/api/v1/client/messages/conversations/:id` | `portal.messages.read` |
| POST | `/api/v1/client/messages/conversations/:id/messages` | `portal.messages.create` |
| GET | `/api/v1/staff/users` | `staff.users.read` |
| GET | `/api/v1/staff/users/:id` | `staff.users.read` |
| PATCH | `/api/v1/staff/users/:id/status` | `staff.users.manage` |
| DELETE | `/api/v1/staff/users/:id/roles/:roleKey` | `staff.users.manage` |
| POST | `/api/v1/staff/role-assignments` | `staff.users.manage` |
| GET | `/api/v1/organizations` | `staff.users.manage` |
| POST | `/api/v1/organizations` | `staff.users.manage` |
| POST | `/api/v1/staff/users/:id/organizations` | `staff.users.manage` |
| DELETE | `/api/v1/staff/users/:id/organizations/:organizationId` | `staff.users.manage` |
| GET | `/api/v1/staff/organizations` | Staff session. The caller's own memberships, including disabled ones. |
| GET | `/api/v1/staff/dashboard/summary` | `crm.leads.read` + organization scope |
| GET | `/api/v1/leads` | Authenticated + `crm.leads.read` + organization scope |
| GET | `/api/v1/leads/:id` | `crm.leads.read` |
| POST | `/api/v1/leads` | `crm.leads.create` |
| PATCH | `/api/v1/leads/:id` | `crm.leads.update` |
| GET | `/api/v1/leads/:id/assignees` | `crm.leads.assign` |
| PATCH | `/api/v1/leads/:id/assignment` | `crm.leads.assign` |
| GET | `/api/v1/companies` | `crm.companies.read` |
| GET | `/api/v1/companies/:id` | `crm.companies.read` |
| POST | `/api/v1/companies` | `crm.companies.create` |
| GET | `/api/v1/contacts` | `crm.contacts.read` |
| GET | `/api/v1/contacts/:id` | `crm.contacts.read` |
| POST | `/api/v1/contacts` | `crm.contacts.create` |
| GET | `/api/v1/activities` | `crm.activities.read`. Feed across accessible leads, newest first. |
| GET | `/api/v1/leads/:id/activities` | `crm.activities.read` |
| POST | `/api/v1/leads/:id/activities` | `crm.activities.create` |

`crm.leads.assign` belongs to `SALES`, `MANAGER` and `ADMIN`.

List responses are paged:

```json
{ "data": [], "meta": { "page": 1, "limit": 20, "total": 0 } }
```

`limit` defaults to 20 and cannot exceed 100. Search, filters and the organization context run on the server. Query parameters, scope rules and audit events are listed in [docs/security/staff-api.md](../security/staff-api.md).

P11 contract changes:

- Lead create no longer accepts `ownerId`. Use the assignment route.
- Activity create no longer accepts `createdBy`. Activity responses carry `actorName` and `actorKind` (`staff`, `system` or `unknown`) instead of `createdBy`. Actor ids are not returned.
- Leads include `ownerName` and `companyName`. Contacts include `companyName`.
- A duplicate contact email in the same scope returns `409 CONFLICT` instead of `400`.

Error contract:

```json
{ "error": { "code": "VALIDATION_ERROR", "message": "...", "details": [] } }
```

Statuses used: 400, 401, 403, 404, 409, 429, 500 and 503. A 500 always carries the generic message "An unexpected error occurred." Responses do not include stack traces, SQL, filesystem paths, storage credentials or connection details.

## Local setup

Frontend-only development does not need PostgreSQL or the API.

```bash
npm install
npm run dev
```

API + database:

```bash
docker compose up -d postgres
cp .env.example .env.local
# Point DATABASE_URL at the local Compose instance (127.0.0.1:5433).
# Compose credentials are development-only values from docker-compose.yml — never reuse them in production.
npm install --prefix server
npm run db:migrate
npm run staff:create -- --email you@example.com --password 'a-long-passphrase' --name 'Your Name'
npm run staff:assign-role -- --email you@example.com --role ADMIN
npm run staff:remove-role -- --email you@example.com --role SALES
npm run client:create -- --email client@example.com --password 'a-long-passphrase' --name 'Client Name' --organization-slug org-a --role CLIENT_VIEWER
npm run client:create-multi-org-fixture
npm run portal:create-project -- --organization-slug org-a --name 'First project'
npm run portal:store-document -- --organization-slug org-a --file ./brief.pdf --name 'Q2 brief' --visibility CLIENT
npm run dev:api
```

In another terminal: `npm run dev`.

Tests (requires the Compose Postgres instance):

```bash
npm run test:api
npm run test:web
```

`npm run db:reset` drops the public schema and remigrates. It is refused when `NODE_ENV=production`.

## Environment

| Variable | Used by | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | API | PostgreSQL connection string |
| `TEST_DATABASE_URL` | API tests | Defaults to `postgres://sst:sst@127.0.0.1:5433/sst_crm_test` |
| `API_PORT` | API | Default `3001` |
| `API_HOST` | API | Default `127.0.0.1` |
| `CORS_ORIGIN` | API | Comma-separated allowed origins. `*` is refused in production. |
| `STAFF_ROUTES_ENABLED` | API | Staff CRM routes. Default on in development/test, off in production. When on, they require authentication. |
| `AUTH_SESSION_SECRET` | API | Required. ≥32 characters. HMAC key for session tokens. |
| `AUTH_SESSION_TTL_SECONDS` | API | Absolute session lifetime. Default `43200`. |
| `AUTH_COOKIE_NAME` | API | Default `sst_staff_session`. |
| `AUTH_COOKIE_SECURE` | API | Default true in production. Production requires true. |
| `AUTH_COOKIE_SAMESITE` | API | `Lax` (default), `Strict`, or `None`. |
| `ENABLE_HSTS` | API | Opt-in HSTS. Default off. |
| `TRUST_PROXY` | API | Trust one reverse proxy. Default off. |
| `STORAGE_PROVIDER` | API | `memory` (tests) or `local` (development). Not a production object store. |
| `STORAGE_LOCAL_DIR` | API | Local adapter root. Default `.local/document-storage`. |
| `STORAGE_MAX_BYTES` | API | Ingest/download size cap. Default 10 MiB. |
| `NODE_ENV` | API | `development` \| `test` \| `production` |
| `VITE_INTAKE_ENDPOINT` | Website | Full URL of `POST /api/v1/project-inquiries`. Empty keeps mailto. |

Never commit `.env` or `.env.local`.

## Security assumptions

P5A baseline: [docs/security/security-baseline.md](../security/security-baseline.md).

- Public intake input is untrusted.
- Body limit is 32 KB.
- In-memory rate limits (per process, per IP + route). Inquiry: 20 / 15 minutes. Global: 120 / minute.
- Honeypot field `website` and optional `formStartedAt` timing.
- CORS is origin-restricted. Unexpected origins are rejected.
- Staff routes require authentication and a permission. They must not be public.
- No file storage, no captcha, no third-party spam service, no password reset, no MFA.
- Client-side file checks are UX only. Attachments are currently not transmitted or stored.
- Vite headers are not production headers.

## Privacy (facts, not legal claims)

Collected from the public form when submitted to the API: name, email, optional company/industry/timeline/budget/capabilities, project type, problem and related text, consent flag, source URL, timestamps.

Used to create an inquiry and a lead so the company can respond. Stored in PostgreSQL. There is no retention job yet.

Do not treat this as a privacy policy or a compliance statement.

## Backups

Production PostgreSQL needs automated backups, a retention policy, and restore tests before CRM data is trusted. P4 does not implement backups.

## Future deployment (not implemented)

```
Internet → HTTPS → static website
                → API (health + project-inquiries only)
                → private PostgreSQL
```

Do not expose PostgreSQL to the internet. Do not reverse-proxy staff routes until authorization exists.

## Future entities (documented only)

Opportunity, Proposal, Contract, Project, Invoice, Meeting, Task, Client User, File, Communication, Support Ticket.

Future path:

Lead → Opportunity → Proposal → Contract → Project → Invoice → Client Portal

Future internal areas: Sales, Projects, Team, Finance, Knowledge, Communication, Analytics.

None of those are implemented in P4.
