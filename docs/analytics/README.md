# Analytics and reports: metric definitions (P14)

This is the reference for what every analytics figure means. Architecture is in
`docs/architecture/analytics-reporting.md` and access rules are in `docs/security/analytics-api.md`.

## Conventions

- **Period**: whole UTC days, `[from 00:00 UTC, to + 1 day 00:00 UTC)`. "In period" means the named
  timestamp falls inside this interval.
- **Now**: figures labelled "now" or "current" describe the state at request time (`range.asOf`),
  regardless of the selected period.
- **Scope**: every figure counts only records in the caller's authorized scope (see the security doc).
- **Rate**: `{ numerator, denominator, percent }`, where `percent = round(numerator × 1000 / denominator) / 10`
  (one decimal place). When the denominator is 0, `percent` is `null` and the UI shows "Not applicable".
- **Money**: `sum()` over `NUMERIC(18,2)` columns in PostgreSQL, grouped by currency, returned as decimal
  strings such as `"1500.10"` with the number of records summed. Currencies are never combined or
  converted. An empty list means there were no matching records.
- **Duration**: whole seconds, `round(avg(extract(epoch FROM (end − start))))`.
- Empty scopes return `0` for counts and zero-filled breakdowns. `null` appears only for a section the
  caller may not read, a rate with no denominator, and an average with no samples.

There is no "revenue" metric. The commercial figures below are named by exactly what they sum.

## CRM (staff only)

| Metric | Definition |
| --- | --- |
| Total leads (now) | Leads in scope, including unassigned intake unless filtered to one organization. Same rule as the staff dashboard summary. |
| Open leads (now) | Total leads minus those with status `WON` or `LOST`. |
| Pipeline by status (now) | Lead count per status, all seven statuses listed. |
| Leads created in period | Leads whose `created_at` is in the period. |
| Created in period, by status | The created-in-period cohort grouped by each lead's status **today**. |
| Created in period, by source | The same cohort grouped by source. |
| Won / lost of created | Cohort leads now `WON` / `LOST`. |
| Win rate | `won ÷ (won + lost)` within the cohort. Open cohort leads are excluded from the denominator because their outcome is not known yet. |
| Companies, contacts | Total now and created in period (`created_at`). Shown only with `crm.companies.read` / `crm.contacts.read`. |
| Activities in period | Activities whose `created_at` is in the period, on leads in scope, by type. Needs `crm.activities.read`. |
| Leads created series | Leads created per bucket (day, week or month). |

**Funnel note.** The CRM stores only a lead's current status, not its stage history. There is therefore
no stage-to-stage conversion rate. The cohort breakdown is the honest funnel: of the leads created in the
period, how many are at each status now.

## Projects

| Metric | Definition |
| --- | --- |
| Projects (now) | Projects in scope, by status (`PLANNED`, `ACTIVE`, `ON_HOLD`, `COMPLETED`, `CANCELLED`). |
| Projects created in period | Projects whose `created_at` is in the period. |
| Milestones (now) | Milestones of projects in scope, by status. |
| Milestone completion | `COMPLETED ÷ (all milestones − CANCELLED)`. Cancelled milestones are not work left to do. |
| Overdue milestones (now) | Milestones with status `PLANNED` or `ACTIVE` and `due_at` before now. |
| Milestones completed in period | Status `COMPLETED` with `completed_at` in the period. |
| Series | Projects created and milestones completed per bucket. |

## Support

| Metric | Definition |
| --- | --- |
| Tickets (now) | Tickets in scope, by status. |
| Open tickets (now) | Status `NEW`, `OPEN` or `PENDING`. `RESOLVED` and `CLOSED` are not open. |
| Open by priority (now) | Open tickets per priority. |
| Created in period | `created_at` in the period; also broken down by priority and category. |
| Resolved in period | `resolved_at` in the period. `resolved_at` is the latest resolution; reopening a ticket clears it. |
| Closed in period | `closed_at` in the period. |
| Average resolution time | Mean of `resolved_at − created_at`, in seconds, over tickets resolved in the period (rows with `resolved_at < created_at` are skipped). `null` with a sample size of 0 when none were resolved. Staff only. |
| Series | Tickets created and resolved per bucket. |

Resolution time is elapsed calendar time. It ignores business hours and is **not** a service-level
measure; the platform has no SLA targets and makes no SLA claims.

## Commercial (staff)

"Now" figures come directly from the P12 commercial summary service, so they match the commercial pages.
Period figures filter the lifecycle timestamps P12 records.

| Metric | Definition |
| --- | --- |
| Proposals by status (now) | Proposal count per status. |
| Proposals sent / accepted / rejected in period | `sent_at` / `accepted_at` / `rejected_at` in the period. |
| Proposal acceptance | `accepted ÷ (accepted + rejected)` in the period. Proposals still awaiting a decision are excluded. |
| Accepted proposal value in period | Sum of `total` of proposals with status `ACCEPTED` and `accepted_at` in the period, per currency. |
| Contracts by status (now), active contracts | Contract count per status; active = status `ACTIVE`. |
| Contracts signed in period | `signed_at` in the period. |
| Invoices by status (now) | Invoice count per status. |
| Invoices issued in period | Invoices with `issued_at` in the period (any status). |
| Invoiced in period | Sum of `total` of invoices issued in the period, excluding `VOID` and `CANCELLED`, per currency. |
| Outstanding (now) | Sum of `amount_due` of invoices with status `ISSUED`, `PARTIALLY_PAID` or `OVERDUE`, per currency (P12 payable statuses). |
| Overdue (now) | Sum of `amount_due` of invoices with status `OVERDUE`, per currency. |
| Payments recorded in period | Payments with `created_at` in the period, by status. |
| Payments received in period | Sum of `amount` of payments with status `SUCCEEDED` and `paid_at` in the period, per currency. |
| Payments refunded in period | Sum of `amount` of payments with status `REFUNDED` and `refunded_at` in the period, per currency. |
| Series | Invoices issued (`issued_at`) and successful payments (`paid_at`) per bucket. |

Payments received and refunded are reported separately and are not netted. A payment refunded later
changes status to `REFUNDED`, so it no longer counts as received in any period.

## Client summary (`/portal/analytics`)

Always for the client's active organization, with P12 client visibility for commercial documents.

| Metric | Definition |
| --- | --- |
| Projects (now) | Organization projects by status. |
| Milestones | Total, by status, overdue now, completion rate and completed in period, as defined above. |
| Support | Open tickets now, tickets by status, created in period and resolved in period. No resolution time. |
| Proposals | Sent proposals by status (now), and proposals received (`sent_at`) in the period. |
| Contracts | Shared contracts by status and active contracts (now). |
| Invoices | Issued invoices by status, outstanding amount per currency (now), and invoices issued in period. |
| Payments | Successful payments on issued invoices with `paid_at` in the period, per currency. |

Clients never see CRM figures, staff names or workloads, other organizations, internal costs or audit data.

## Reports

| Report | Columns |
| --- | --- |
| Organization summary | Organization; with CRM access: open leads, leads created in period; with project analytics: active projects, overdue milestones; with support access: open tickets, tickets created in period; with invoice access: invoices issued in period, unpaid invoices (P12 payable statuses). |
| CRM report | Organization (plus "Unassigned intake"), total leads, open leads, leads created in period, created in period and now won, created in period and now lost. |
| Project report | Organization, projects, planned, active, on hold, completed, cancelled, milestones, milestones completed, overdue milestones, milestones completed in period. |
| Support report | Organization, tickets created in period, tickets resolved in period, open tickets, pending client, average resolution (seconds, empty when none resolved). |
| Commercial report | Organization, currency, invoices issued in period, invoiced in period, payments received in period, payments refunded in period, outstanding now, overdue now. One row per organization and currency. |

Reports are limited to 500 rows and say when they are truncated. CSV exports are audited (see the
security doc); viewing a report on screen is not.

## Using the UI

- **Staff**: open **Analytics** in the sidebar. Choose a period (preset or custom UTC dates) and,
  optionally, one organization in the scope bar. Tabs you cannot use are hidden. On **Reports**, choose a
  report to preview it and select **Download CSV** to export it.
- **Client**: open **Analytics** in the portal sidebar and choose a period.

## Testing

- Backend: `server/test/analytics.test.ts` checks every metric above against deterministic March 2025
  fixtures with exact expected values, plus isolation, RBAC, date validation, CSV safety and the
  read-only guarantee.
- Frontend: `src/lib/analyticsFormat.test.ts`, `src/staff/analytics/analytics.ui.test.ts` and
  `src/portal/analytics/analytics.ui.test.ts` test formatting, permission helpers, request URLs, CSV
  download handling, failure-state mapping and static source checks. The runner does not render React
  components, so rendering is verified only by manual browser QA.
