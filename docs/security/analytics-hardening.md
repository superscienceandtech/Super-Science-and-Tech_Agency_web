# P14.1 analytics hardening: security

Extends [`analytics-api.md`](analytics-api.md) (P14). Every P14 rule still applies: authorization before aggregation, organization membership as the tenant boundary, no aggregate across organizations the caller cannot see, typed DTOs only, and no internal identifiers in figures.

## 1. New endpoints and their checks

All paths are under `/api/v1`. "Scope" means `staffAnalyticsScope`: the caller's memberships in **ACTIVE** organizations; a supplied `organizationId` outside that set is refused with 400 before any query runs.

| Endpoint | Permission | Extra checks |
|---|---|---|
| `GET /staff/analytics/staff` | `analytics.staff.read` | Scope; `organizationId=unassigned` refused (400); sections need `support.tickets.read`, `crm.leads.read`, `crm.activities.read` or are `null`. |
| `GET /staff/analytics/reports/:report/export.pdf` | any analytics permission, plus the report's own permission | Scope, 500-row bound, 30 per minute, audit event. |
| `GET /staff/analytics/saved-reports` | any analytics permission | Owner only; reports for organizations the owner lost are hidden. |
| `POST /staff/analytics/saved-reports` | any analytics permission, plus the report's own permission | CSRF, 30 writes per minute, strict schema, range and scope validated like a live report, 50 per owner. |
| `DELETE /staff/analytics/saved-reports/:id` | any analytics permission | CSRF; owner only (404 otherwise). |
| `PUT` / `DELETE /staff/analytics/saved-reports/:id/schedule` | any analytics permission, plus the report's own permission for PUT | CSRF; owner only; rolling presets only; 10 schedules per owner; audited. |
| `GET /staff/analytics/saved-reports/:id/runs` | any analytics permission | Owner only; organization access re-checked. |
| `GET /staff/analytics/report-runs/:id/export.csv` / `.pdf` | any analytics permission, plus the report's own permission | Owner only (404); organization access re-checked against the organizations the stored figures cover; 30 per minute; audit event with `source: SCHEDULED_RUN`. |
| `GET /staff/support/sla-policy?organizationId=` | `support.tickets.read` | Organization required and must be in scope. |
| `PUT /staff/support/sla-policy` | `support.sla.manage` | CSRF, 30 writes per minute, organization in scope, strict schema, calendar validation, audited. |
| `PATCH /organizations/:id/timezone` | `staff.users.manage` (ADMIN) | CSRF; IANA identifier known to the runtime and PostgreSQL; audited. |

Client routes are unchanged: the client summary resolves its period in the client's own organization timezone and still accepts no organization parameter.

## 2. Permission matrix (new permissions)

| Permission | VIEWER | STAFF | SALES | MANAGER | ADMIN | Client roles |
|---|---|---|---|---|---|---|
| `analytics.staff.read` | no | no | no | yes | yes | n/a |
| `support.sla.manage` | no | no | no | yes | yes | n/a |

Granted by migration `013` to MANAGER and ADMIN only; not added to any role automatically by prefix outside those two. Staff operations figures are about colleagues, so they are a management duty; STAFF and SALES keep their P14 access and nothing more.

## 3. Isolation rules

- **Lead history**: no organization column; every query joins `leads` and applies the CRM scope to the lead's current organization. A forged organization is refused (400), not zeroed.
- **SLA policy**: one row per organization, read and written only for an organization in scope. The policy view omits the organization id and the editor's identity.
- **SLA results**: policies are loaded only for organizations in scope; tickets are joined to their own organization's policy.
- **Staff operations**: lists only staff with a membership in the scoped organizations, and every count is restricted to records of those organizations. A person's work in another organization is not visible. Response contains names and statuses only, no ids or emails.
- **Saved reports and schedules**: identified by owner and id together; any other staff user gets 404, including other staff in the same organization. Clients cannot reach these routes (401). Staff and client identity domains stay separate; client saved reports do not exist.
- **Scheduled runs**: at run time the owner's status, report permission, and organization membership are re-checked, and a failure stores a SKIPPED run with no figures. The stored run records which organizations it covers; a download is refused if the owner no longer has every one of them.
- **Cache**: none exists. Analytics responses are `Cache-Control: no-store`, so no shared or browser cache can return one caller's figures to another. If a cache is ever added, keys must include the exact organization set, the permission-dependent sections, the report, the period, and the timezone.

## 4. Data exposure rules

- No SQL, filter expressions, or column choices are accepted anywhere; saved reports store a report key, a range rule, and a scope.
- PDF and CSV are built from the same bounded DTO; filenames come from validated values only.
- Audit metadata for exports, schedules, SLA policies, and timezone changes holds settings and counts only, never figures or record content.
- The staff operations page uses factual labels only; there is no ranking, score, or "best" wording (tested).

## 5. Security tests (server/test/analyticsHardening.test.ts)

| Case | Result |
|---|---|
| Alpha → Beta (forged organization on dashboard, CRM, support, staff, reports, PDF, SLA policy) | 400 |
| Staff → client analytics | 401 |
| Client → staff analytics, saved reports, SLA policy | 401 |
| Staff A → staff B (saved report, schedule, runs, run download) | 404 |
| Analytics cache A → B | No cache; same query string returns each caller's own figures; `no-store` on both |
| Saved report A → B | 404, and B's list is empty |
| Scheduled report A → B | 404 |
| PDF A → B | 400 (forged organization) |
| Lead history A → B | 400 for a forged organization; B's own scope shows none of A's history |
| SLA policy A → B | 400 read and write |
| No organization supplied | Authorized scope used |
| Disabled organization | Its id leaves the scope: 400 |
| Disabled user | 401; scheduled runs skipped with `OWNER_DISABLED` |
| No analytics permission | 403 (VIEWER on dashboard and saved reports; SALES on support; STAFF/SALES/VIEWER on staff operations) |
| Demoted owner | Scheduled run skipped with `PERMISSION_REVOKED`; stored run download 403 |

## 6. QA cleanup safety

`npm run qa:cleanup` refuses `NODE_ENV=production`, any non-loopback database host, and unknown arguments; it is a dry run unless `--confirm` is given. It only matches `p13-*`/`p14-*@example.test` identities and `p13-*`/`p14-*` organization slugs, checks the pattern in SQL and JavaScript, protects `qa-staff@example.com` by name, keeps organizations still referenced by business records, deletes in one transaction that aborts on any unexpected reference, and never deletes audit history.
