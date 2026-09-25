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

Staff CRM routes exist so the domain can be exercised. They are **unauthenticated**. Do not expose this API to the public internet until staff authentication exists. The process binds to `127.0.0.1` by default.

## Entities implemented now

| Entity | Purpose |
| --- | --- |
| `ProjectInquiry` | Immutable-enough record of a website intake. Always stored first. |
| `Lead` | Qualification object. Created or reused from an inquiry. |
| `Company` | Organization, created when an inquiry includes a company name. |
| `Contact` | Person. Matched by email. |
| `Activity` | NOTE, EMAIL, CALL, MEETING, STATUS_CHANGE on a lead. |

## Identifiers and time

- Primary keys are UUID (`gen_random_uuid()`).
- All timestamps are `timestamptz`.
- `updated_at` is maintained by a trigger on companies, contacts, and leads.

## Contact email uniqueness

`contacts.email` is globally unique in P4. The same person is one contact; a later inquiry can move `company_id`. A future multi-tenant or multi-org model may change this to a scoped uniqueness rule. Do not assume this decision is final.

`owner_id` on leads is a nullable UUID without a user table. Staff users are not implemented.

## Lead lifecycle

This is an initial, extensible list — not a finished sales process:

`NEW → CONTACTED → QUALIFIED → DISCOVERY → PROPOSAL → WON | LOST`

P4 does not enforce transition rules. A second website inquiry from an email that already has an open (not WON/LOST) lead attaches to that lead and adds an activity.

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
| GET | `/api/v1/leads` | Unauthenticated staff |
| GET | `/api/v1/leads/:id` | |
| POST | `/api/v1/leads` | |
| PATCH | `/api/v1/leads/:id` | |
| GET | `/api/v1/companies` | |
| POST | `/api/v1/companies` | |
| GET | `/api/v1/contacts` | |
| POST | `/api/v1/contacts` | |
| GET | `/api/v1/leads/:id/activities` | |
| POST | `/api/v1/leads/:id/activities` | |

Error contract:

```json
{ "error": { "code": "VALIDATION_ERROR", "message": "...", "details": [] } }
```

Production 500s do not include stack traces, SQL, or filesystem paths.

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
# set DATABASE_URL, CORS_ORIGIN, and VITE_INTAKE_ENDPOINT as in .env.example
npm install --prefix server
npm run db:migrate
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
| `NODE_ENV` | API | `development` \| `test` \| `production` |
| `VITE_INTAKE_ENDPOINT` | Website | Full URL of `POST /api/v1/project-inquiries`. Empty keeps mailto. |

Never commit `.env` or `.env.local`.

## Security assumptions

- Public intake input is untrusted.
- Body limit is 32 KB.
- In-memory rate limits (per process, per IP + route).
- Honeypot field `website` and optional `formStartedAt` timing.
- CORS is origin-restricted.
- No file storage, no authentication, no captcha, no third-party spam service.
- Client-side file checks are UX only.

## Privacy (facts, not legal claims)

Collected from the public form when submitted to the API: name, email, optional company/industry/timeline/budget/capabilities, project type, problem and related text, consent flag, source URL, timestamps.

Used to create an inquiry and a lead so the company can respond. Stored in PostgreSQL. There is no retention job yet.

Do not treat this as a privacy policy or a compliance statement.

## Backups

Production PostgreSQL needs automated backups, a retention policy, and restore tests before CRM data is trusted. P4 does not implement backups.

## Future deployment (not implemented)

```
Browser → HTTPS → static website
                → API (this service)
                → PostgreSQL
```

## Future entities (documented only)

Opportunity, Proposal, Contract, Project, Invoice, Meeting, Task, Client User, File, Communication, Support Ticket.

Future path:

Lead → Opportunity → Proposal → Contract → Project → Invoice → Client Portal

Future internal areas: Sales, Projects, Team, Finance, Knowledge, Communication, Analytics.

None of those are implemented in P4.
