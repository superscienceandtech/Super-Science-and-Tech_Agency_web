# Analytics and reporting (P14)

P14 adds a **read-only** analytics layer on top of the existing CRM (P5), projects (P9), commercial
(P12) and support (P13) data. It answers "how many, how much, and how fast" for the records a user can
already read, and exports the same figures as CSV reports.

It does not add tables, background jobs, caches, a warehouse, forecasting, or a query builder. Every
figure is computed by PostgreSQL at request time from the business tables, using the same scope rules as
the domain APIs.

## Components

| Layer | Location | Responsibility |
| --- | --- | --- |
| Migration | `database/migrations/012_analytics_reporting.sql` | Five staff permissions, one client permission, role grants, five indexes. No tables and no business rows. |
| Period | `server/src/analytics/dateRange.ts` | Resolves presets and custom ranges into UTC day boundaries, chooses the chart bucket. |
| Validation | `server/src/analytics/validation.ts` | Strict Zod schemas for the query string (unknown keys are rejected). |
| Scope | `server/src/analytics/scope.ts` | Turns the caller's active memberships plus an optional filter into SQL predicates. |
| SQL helpers | `server/src/analytics/sql.ts` | Bound-parameter period predicates, bucketed counts, per-currency NUMERIC sums, rates. |
| Domain modules | `crmAnalytics.ts`, `projectAnalytics.ts`, `supportAnalytics.ts`, `commercialAnalytics.ts` | One module per domain. Each returns typed DTOs, never database rows. |
| Composition | `dashboardService.ts`, `clientAnalytics.ts`, `reports.ts` | Build the dashboard, the client summary and the report tables from the domain modules. |
| CSV | `server/src/analytics/csv.ts` | RFC 4180 output with formula-injection protection. |
| HTTP | `server/src/controllers/analyticsController.ts`, `server/src/routes/analytics.ts` | Permission checks, query parsing, envelope, export audit. |
| Staff UI | `src/staff/pages/analytics/*`, `src/staff/analytics/*` | Dashboard, CRM, projects, support, commercial and reports tabs inside `StaffShell`. |
| Client UI | `src/portal/pages/AnalyticsPage.tsx`, `src/portal/analytics/api.ts` | `/portal/analytics` summary for the active organization. |
| Shared UI | `src/components/analytics/*`, `src/lib/analyticsFormat.ts` | Range controls, KPI cards, accessible bar tables and trend charts, formatting. |

## Request flow

1. `staffAuth` or `clientAuth` authenticates the session (disabled users and revoked sessions fail here).
2. Route middleware checks the analytics permission (`requirePermission` / `requireClientPermission`).
3. The controller checks any additional domain read permission (for example `crm.leads.read`).
4. The query string is parsed strictly. `preset`, `from`, `to` and, for staff, `organizationId` are the only accepted keys.
5. The server resolves the period. The browser never sends computed timestamps.
6. The scope is built from the session's **active** memberships. A requested organization outside them is refused with 400.
7. Only then do the aggregate queries run, each with the scope predicate in its `WHERE` clause.
8. The response is `{ data }` (reports add `meta`). Every value is projected into a DTO field.

Authorization happens before aggregation: steps 2, 3 and 6 all complete before any analytics SQL runs.

## Endpoints

| Method and path | Permission (route) | Additional checks |
| --- | --- | --- |
| `GET /api/v1/staff/analytics/dashboard` | `analytics.dashboard.read` | Each section needs its domain permission (see the security doc). |
| `GET /api/v1/staff/analytics/crm` | `analytics.crm.read` | `crm.leads.read`. Companies, contacts and activities blocks need their own read permission. |
| `GET /api/v1/staff/analytics/projects` | `analytics.projects.read` | none |
| `GET /api/v1/staff/analytics/support` | `analytics.support.read` | `support.tickets.read` |
| `GET /api/v1/staff/analytics/commercial` | `analytics.commercial.read` | At least one `commercial.*.read`. Each block needs its own read permission. |
| `GET /api/v1/staff/analytics/reports/:report` | any analytics permission | The report's own permission set (see below). Unknown report keys return 404. |
| `GET /api/v1/staff/analytics/reports/:report/export.csv` | any analytics permission | Same as the JSON report, plus a rate limit of 30 exports per minute. |
| `GET /api/v1/client/analytics/summary` | `portal.analytics.read` | Each section needs the matching existing portal read permission. |

All routes are `GET`. None of them writes business records, sends notifications, or changes statuses,
assignments or balances. The only write is the `ANALYTICS_REPORT_EXPORTED` audit event on CSV export.

## Date ranges

All periods are **whole UTC calendar days**, matching the UTC timestamps the platform stores. A period
is the half-open interval `[from 00:00 UTC, (to + 1 day) 00:00 UTC)`.

| Preset | From | To |
| --- | --- | --- |
| `TODAY` | today | today |
| `LAST_7_DAYS` | today − 6 days | today |
| `LAST_30_DAYS` (default) | today − 29 days | today |
| `LAST_90_DAYS` | today − 89 days | today |
| `THIS_MONTH` | first day of this month | today |
| `LAST_MONTH` | first day of last month | last day of last month |
| `THIS_QUARTER` | first day of this calendar quarter | today |
| `THIS_YEAR` | 1 January | today |
| `CUSTOM` | `from` | `to` |

`CUSTOM` rules, enforced on the server (the browser repeats them only as early feedback):

- Both `from` and `to` are required and must be real calendar dates in `YYYY-MM-DD` form (`2026-02-30` is refused).
- `from` must not be after `to`, must not be before `2000-01-01`, and `to` must not be in the future.
- The range is at most **366 days**, so no request scans unbounded history.
- `from` and `to` with any other preset are refused, so a client cannot shift a preset.

Every invalid range returns `400 VALIDATION_ERROR` with a message; nothing is silently clamped.

Charts bucket by **day** for ranges up to 31 days, **ISO week** (Monday start) up to 92 days, and
**month** beyond that. Buckets follow PostgreSQL `date_trunc` in UTC. The first and last buckets can be
partial, and empty buckets are filled with zero.

"Current" figures (open leads, open tickets, outstanding balances, overdue milestones) describe the state
at request time (`range.asOf`), not at the end of the period. The UI labels them "now".

## Organization scope

- Staff scope is `req.staffOrganizationIds`: the caller's memberships in **ACTIVE** organizations. An ADMIN
  with no memberships has an empty list and sees zero organization analytics.
- CRM figures follow the P5 rule: records with no organization ("unassigned intake") plus the caller's
  organizations. Projects, support and commercial records always belong to an organization, so the
  unassigned filter matches nothing there.
- `organizationId` narrows the scope to one membership or to `unassigned`. Anything else is refused with
  400 rather than returning zeros, and the refusal happens before any query.
- Client scope is always the session's active organization. The client query schema has no
  organization field, and unknown keys are rejected.

## Metrics

Every metric is a count, a ratio with its numerator and denominator, a duration in seconds, or a
per-currency NUMERIC amount. The full list of definitions is in `docs/analytics/README.md`.

Rules shared by every metric:

- **Rates** are returned as `{ numerator, denominator, percent }`. `percent` is rounded to one decimal
  place and is `null` when the denominator is 0, because the rate is undefined rather than zero. The UI
  shows "Not applicable" and the parts ("0 of 0").
- **Money** is summed by PostgreSQL over `NUMERIC(18,2)` columns and returned as a decimal string per
  currency. Currencies are never added together or converted. JavaScript never does arithmetic on amounts.
- **Counts** of an empty scope are `0`, and breakdowns list every status with zero counts. `null` is used
  only where documented: a section the caller may not read, a rate with a zero denominator, or an average
  resolution time with no resolved tickets.

## Reports

Reports are tables built from the same per-organization functions as the dashboards, so a report and the
matching analytics page always agree.

| Key | Title | Rows | Permissions (all required) |
| --- | --- | --- | --- |
| `organizations` | Organization summary | One per organization in scope | `analytics.dashboard.read`. Columns are added per domain permission. |
| `crm` | CRM report | One per organization plus "Unassigned intake" when unfiltered or filtered to it | `analytics.crm.read`, `crm.leads.read` |
| `projects` | Project report | One per organization | `analytics.projects.read` |
| `support` | Support report | One per organization | `analytics.support.read`, `support.tickets.read` |
| `commercial` | Commercial report | One per organization and currency with any invoice or payment | `analytics.commercial.read`, `commercial.invoices.read`, `commercial.payments.read` |

- Rows are projected onto the declared columns only, so no extra field from a query can reach a report.
- Reports contain organization names and figures. They contain no UUIDs, user names, emails or notes.
- Reports are bounded at **500 rows**. When more exist, `meta.truncated` is `true`, the UI says so, and the
  export audit event records it.
- The JSON endpoint returns `{ data: { range, scope, report: { key, title, columns, rows } }, meta: { rowCount, truncated } }`.
- The CSV endpoint returns the same table as `text/csv; charset=utf-8` with
  `Content-Disposition: attachment; filename="sst-<report>-report-<from>-to-<to>.csv"`.
- There is no PDF export.

## CSV safety

`server/src/analytics/csv.ts`:

- Lines end in CRLF and every text cell is double-quoted with embedded quotes doubled (RFC 4180).
- Text starting with `=`, `+`, `-`, `@`, a tab or a carriage return is prefixed with `'`, so spreadsheet
  applications show it as text instead of running it as a formula.
- Count and seconds cells must be non-negative safe integers, and money cells must match
  `^\d{1,16}\.\d{2}$`. Anything else becomes an empty cell rather than raw text.
- Headers are fixed labels from the server.

## Indexes

Existing indexes cover `organization_id + status` and `organization_id + updated_at`, but period metrics
filter on organization plus a creation or event timestamp. Migration 012 adds:

| Index | Serves |
| --- | --- |
| `leads (organization_id, created_at)` | Leads created in period, lead series, CRM report |
| `support_tickets (organization_id, created_at)` | Tickets created in period, ticket series |
| `support_tickets (organization_id, resolved_at) WHERE resolved_at IS NOT NULL` | Resolved in period, resolution time |
| `invoices (organization_id, issued_at) WHERE issued_at IS NOT NULL` | Invoices issued and invoiced amount in period |
| `payments (organization_id, paid_at) WHERE paid_at IS NOT NULL` | Payments received in period, payment series |

Partial indexes skip rows whose timestamp is empty (unresolved tickets, draft invoices, pending payments),
which those queries never match.

## Frontend

- **Staff**: `/staff/analytics` with tabs for the dashboard, CRM, projects, support, commercial and
  reports. Tabs and the sidebar link only appear when the matching permission is held; these are hints,
  and the API re-checks every request. The period lives in the URL (`preset`, `from`, `to`); the
  organization comes from the existing organization scope selector in `StaffShell`.
- **Client**: `/portal/analytics` shows projects, support and billing summaries for the active
  organization, with the same range controls.
- **States**: loading, empty ("No records in this period"), error, permission denied (403) and invalid
  range (400, showing the server message) are separate views. The portal also checks a custom range from
  the URL before requesting it and shows the problem instead of a failed request; the server remains the
  authority.
- **Charts** are CSS bars without a charting dependency. Bars are `aria-hidden`; each chart has a text
  summary and a real data table (`<table>` or a `<details>` table), so screen readers read the numbers
  rather than the shapes.
- No polling, WebSockets, `localStorage` or `sessionStorage`. Data loads when the page or range changes.

## Performance approach

- Every query is a single aggregate (`count(*) FILTER (...)`, `sum(...)`) over the scoped rows, with the
  scope and period in the `WHERE` clause. No per-row round trips.
- A page's queries run in parallel with `Promise.all`.
- Ranges are capped at 366 days and reports at 500 rows.
- Local measurements from P14 QA (Windows laptop, PostgreSQL 16 in Docker, production preview proxy).
  These are **not load tests** and say nothing about production-scale performance or concurrency:
  - End-to-end API timings on the small development dataset, 15 sequential requests each: median 17–27 ms
    per analytics endpoint and CSV export, worst single request under 50 ms.
  - Plan check on a throwaway database with 200,000 synthetic leads and 100,000 synthetic tickets across
    50 organizations: "leads created in 90 days for one organization" used
    `leads_organization_created_idx` (0.7 ms; 3.1 ms with the index dropped), and "tickets resolved in
    90 days plus average resolution" used `support_tickets_organization_resolved_idx` (0.4 ms; 2.1 ms
    without it). Single-query timings, no concurrency.

## Limitations

- The CRM has no stage history, so there is no stage-to-stage conversion funnel. The lead figures are the
  current pipeline, the cohort of leads created in the period grouped by their status today, and the win
  rate of that cohort.
- Support resolution time uses the ticket's latest `resolved_at`. A reopened ticket clears it, so earlier
  resolutions are not counted. There are no business hours and no SLA targets.
- "Current" figures reflect request time, not the end of a historical period.
- Periods are UTC days. Users in other time zones see UTC boundaries, and the UI says so.
- There are no staff performance metrics (per-person workload or resolution times). They were deferred
  because they need a separate permission and privacy review.
- Frontend tests exercise permission helpers, API request shapes, formatting and static checks. The test
  runner cannot render React components, so component rendering is covered only by manual browser QA.

## Deferred

Staff performance analytics (`analytics.staff.read`), stage-history funnels, scheduled or emailed
reports, PDF export, saved report configurations, forecasting, real-time updates, caching or materialized
views, and any external BI integration.
