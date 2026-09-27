# Analytics API security (P14)

Analytics aggregates data across many records, so it is treated as a data-access surface in its own
right: **even an aggregate count can leak data**. The API reuses the existing RBAC and organization
membership model. There is no separate analytics authorization system.

## Principles

1. **Membership is the tenant boundary.** Staff scope is the caller's memberships in ACTIVE organizations
   (`req.staffOrganizationIds`). ADMIN does not mean "all organizations": an ADMIN with no memberships
   sees zero organization analytics (only unassigned CRM intake, as in P5).
2. **Authorize before aggregating.** Route permission, domain permission and organization filter are all
   checked before any analytics SQL runs. The scope predicate is inside every aggregate's `WHERE` clause.
3. **The server decides the scope and the period.** The browser may send `preset`, `from`, `to` and, for
   staff only, `organizationId`. Nothing else is accepted (strict schemas reject unknown keys, so
   `companyId`, `projectId`, `staffUserId`, `status` and similar parameters return 400).
4. **Analytics never widens access.** Each dashboard section and report column also requires the domain
   read permission the caller would need to see the underlying records.
5. **Read-only.** All routes are `GET`. Queries only `SELECT`. The single write is the export audit event.
6. **No identifiers leave the API.** Responses are DTOs built field by field: organization names and slugs
   (staff only), counts, rates, seconds and decimal strings. No UUIDs, user names, emails, notes, storage
   keys, provider references or audit metadata.

## Staff permissions

Migration 012 adds five permissions and grants them deliberately rather than to every role:

| Permission | VIEWER | STAFF | SALES | MANAGER | ADMIN |
| --- | --- | --- | --- | --- | --- |
| `analytics.dashboard.read` | – | ✓ | ✓ | ✓ | ✓ |
| `analytics.crm.read` | – | – | ✓ | ✓ | ✓ |
| `analytics.projects.read` | – | – | – | ✓ | ✓ |
| `analytics.support.read` | – | – | – | ✓ | ✓ |
| `analytics.commercial.read` | – | – | – | ✓ | ✓ |

Reasoning:

- **VIEWER** is a read-only CRM role. Organization-wide aggregates go beyond browsing individual records,
  so VIEWER gets no analytics and receives 403 on every analytics route.
- **STAFF** reads the dashboard. With its domain permissions that shows the CRM and support sections only.
- **SALES** reads the dashboard and CRM analytics. It has no commercial analytics: it can read proposals
  and contracts record by record, but not invoice, payment or balance aggregates. Its dashboard therefore
  has no commercial section, and `/commercial` returns 403.
- **MANAGER** and **ADMIN** read every area, within their memberships.

The code map (`server/src/auth/roles.ts`) and the database grants are tested to match.

### What each role sees

| Surface | VIEWER | STAFF | SALES | MANAGER / ADMIN |
| --- | --- | --- | --- | --- |
| Dashboard | 403 | CRM, support | CRM | CRM, projects, support, commercial |
| CRM analytics | 403 | 403 | ✓ | ✓ |
| Project analytics | 403 | 403 | 403 | ✓ |
| Support analytics | 403 | 403 | 403 | ✓ |
| Commercial analytics | 403 | 403 | 403 | ✓ (blocks per commercial read permission) |
| Organization summary report | 403 | CRM and support columns | CRM columns | All columns |
| CRM report | 403 | 403 | ✓ | ✓ |
| Project, support, commercial reports | 403 | 403 | 403 | ✓ |

Section rules on the dashboard:

| Section | Requires |
| --- | --- |
| CRM | `crm.leads.read` |
| Projects | `analytics.projects.read` |
| Support | `support.tickets.read` |
| Commercial | `analytics.commercial.read` and at least one `commercial.*.read`; each block needs its own read permission |

A section the caller may not read is `null` in the response and absent from the UI. It is never shown as
zeros, because zeros would be a false statement.

## Client permissions

`portal.analytics.read` is granted to `CLIENT_VIEWER`, `CLIENT_MEMBER` and `CLIENT_ADMIN`, because the
summary only aggregates records those users can already open in the portal. Each section additionally
requires the existing portal permission:

| Section | Requires | Visibility rule |
| --- | --- | --- |
| Projects and milestones | `portal.projects.read` | All projects of the organization (as in P9) |
| Support | `portal.support.read` | All tickets of the organization (as in P13; tickets have no internal notes) |
| Proposals | `portal.proposals.read` | Sent proposals only (P12 `PROPOSAL_VISIBLE`) |
| Contracts | `portal.contracts.read` | Shared contracts only (P12 `CONTRACT_VISIBLE`) |
| Invoices | `portal.invoices.read` | Issued invoices only (P12 `INVOICE_VISIBLE`) |
| Payments | `portal.payments.read` | Payments on issued invoices (P12 `PAYMENT_VISIBLE`) |

The P12 visibility constants are exported from `server/src/commercial/clientService.ts` and reused, so
analytics cannot count a draft invoice or an unsent proposal that the client cannot see.

Clients never see: CRM leads, companies, contacts or activities; internal staff metrics or staff
identities; resolution-time analytics; other organizations; audit data; internal costs or provider data.
The client query has no organization parameter: the organization is the session's active organization,
checked by `requireClientOrganizationScope`.

## Organization filter

| Input | Result |
| --- | --- |
| No `organizationId` | All of the caller's active memberships (plus unassigned CRM intake for CRM figures) |
| A membership's UUID | That organization only |
| `unassigned` | CRM unassigned intake only; project, support and commercial figures match nothing |
| A UUID outside the memberships (another tenant, a disabled organization, a random UUID) | `400 VALIDATION_ERROR` before any query |
| Not a UUID | 400 |

Refusing a forged filter, rather than silently returning zeros, makes misuse visible and cannot be used to
tell existing from non-existing organizations: both return the same 400.

## Date range abuse

Ranges are resolved on the server. Invalid dates, reversed ranges, future end dates, dates before
2000-01-01, spans over 366 days, and `from`/`to` combined with a non-custom preset all return 400. The cap
bounds how much history one request can scan.

## Disabled users and organizations

- A disabled staff or client user fails authentication (existing P4/P7 session checks) and receives 401.
- A disabled organization drops out of `staffOrganizationIds`, so staff analytics stop counting it and a
  filter naming it returns 400. A client whose active organization is disabled is refused (401 or 403,
  depending on which existing client session check catches it first).

## Session separation

Staff routes require the staff session cookie and client routes require the client session cookie. A
client session on a staff analytics route, or a staff session on the client route, is rejected with 401.

## Export controls

- Exports use the same permission checks and scope as the JSON reports. An unauthorized export returns
  403 with no body data, and writes no audit event.
- Unknown report keys return 404 for everyone who passed the route check, so keys cannot be probed.
- Exports are rate-limited to 30 per minute.
- Each successful export writes one `ANALYTICS_REPORT_EXPORTED` event to `security_audit_events`:
  - `actor_type = STAFF`, `actor_id` = the staff user, `resource_type = analytics_report`, `resource_id` = report key.
  - `organization_id` = the filtered organization, or null for all memberships or unassigned intake.
  - Metadata: `report`, `preset`, `from`, `to`, `scope` (`ALL`, `ORGANIZATION`, `UNASSIGNED`), `rows`, `truncated`.
    No figures, names or row contents are stored.
- Dashboard and JSON report reads are **not** audited. They are ordinary reads, and auditing every read
  would flood the audit log without adding accountability; exports are audited because the data leaves the
  platform.
- CSV cells are escaped and protected against formula injection (see the architecture doc). Reports
  contain no UUIDs or personal identifiers.

## Response hygiene

- Global headers already set `Cache-Control: no-store` and `X-Content-Type-Options: nosniff`, which
  covers the JSON and CSV responses.
- Error responses use the existing error envelope and never include SQL or stack traces.
- All SQL uses bound parameters built with `SqlWhere`. Column and table names in helpers are fixed strings
  from the code, never from the request.

## Tested cases

`server/test/analytics.test.ts` covers each case with exact expected values:

| Case | Expected |
| --- | --- |
| Client Alpha reads Alpha analytics | 200 with Alpha figures only |
| Client Alpha tries Beta (`organizationId` in the query) | 400; the query schema has no organization field |
| Staff Alpha reads Alpha analytics | 200 with Alpha figures |
| Staff Alpha filters to Beta | 400 before any query |
| ADMIN with no memberships | 200 with zero organization figures (only unassigned CRM intake) |
| VIEWER | 403 on every analytics route and report |
| SALES on commercial analytics or the commercial report | 403; dashboard has no commercial section |
| Disabled organization | Dropped from staff figures, filter refused (400); client refused (401/403) |
| Disabled user | 401 on both APIs |
| Forged `organizationId`, `companyId`, `projectId`, `staffUserId`, `status`, unknown keys | 400 |
| Forged date ranges | 400 |
| Unauthorized report export | 403, no CSV data, no audit event |
| Client session on staff analytics | 401 |
| Staff session on client analytics | 401 |
| Analytics reads | No business row, audit event or notification changes |
