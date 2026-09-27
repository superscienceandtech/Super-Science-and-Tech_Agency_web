# BI integration boundary

Status: **boundary defined, no external integration**. P14.1 does not connect to any BI platform, warehouse, or third-party API. This document defines the stable interface a future integration must use, so that it never needs direct database access.

## 1. Principles

1. **No direct database access for BI tools.** A BI tool never receives database credentials, a read replica, or SQL access. It consumes the same report DTOs the staff UI and exports use, through the same permission and organization checks.
2. **No arbitrary queries.** Consumers choose a report key, a period, and a scope. They cannot supply SQL, expressions, or column lists.
3. **Same authorization.** A BI export is a staff export: it runs as a staff identity with RBAC and organization membership, is rate-limited, and writes an `ANALYTICS_REPORT_EXPORTED` audit event.
4. **CSV remains the interchange format.** RFC 4180 CSV with UTF-8, a header row, and formula-injection protection is the supported external format. JSON is available for programmatic consumers; PDF is for people.

## 2. Supported interfaces (today)

| Interface | Path (under `/api/v1/staff/analytics`) | Format | Notes |
|---|---|---|---|
| Report JSON | `reports/:report` | `{ data: { range, scope, report: { key, title, columns, rows } }, meta: { schemaVersion, rowCount, truncated } }` | Session auth. |
| Report CSV | `reports/:report/export.csv` | `text/csv; charset=utf-8` | Audited, 30 per minute. |
| Report PDF | `reports/:report/export.pdf` | `application/pdf` | Audited, 30 per minute. For people, not machines. |
| Stored scheduled run | `report-runs/:id/export.csv` / `.pdf` | Same as above | The stored DTO from the run; owner only. |

Report keys: `crm`, `projects`, `support`, `commercial`, `organizations`.

Query parameters: `preset` (`TODAY`, `LAST_7_DAYS`, `LAST_30_DAYS`, `LAST_90_DAYS`, `THIS_MONTH`, `LAST_MONTH`, `THIS_QUARTER`, `THIS_YEAR`, `CUSTOM`), `from` and `to` (`YYYY-MM-DD`, CUSTOM only, at most 366 days), and `organizationId` (an organization the caller belongs to, or `unassigned` for the CRM intake). Any other parameter is refused with 400.

## 3. Report schema (schemaVersion 1)

```json
{
  "key": "support",
  "title": "Support report",
  "columns": [
    { "key": "organization", "label": "Organization", "type": "text" },
    { "key": "createdInPeriod", "label": "Tickets created in period", "type": "count" }
  ],
  "rows": [{ "organization": "QA Alpha", "createdInPeriod": 3 }],
  "truncated": false,
  "range": { "preset": "CUSTOM", "from": "2025-03-01", "to": "2025-03-31", "days": 31, "bucket": "day", "asOf": "…", "timezone": "UTC" },
  "scope": { "kind": "ORGANIZATION", "organization": { "name": "QA Alpha", "slug": "qa-alpha" } }
}
```

Column `type` is one of `text`, `count`, `money`, `seconds`. Money cells are decimal strings with their currency in a separate `currency` text column; they are never floats and never converted between currencies. Rows are capped at 500 per report; `truncated` says when the cap applied.

### Stability rules

- Column `key` values are the stable metric names. Labels may change; keys do not change within a schema version.
- Adding a column is backward compatible. Removing or renaming a column key, or changing a column type, increments `schemaVersion`.
- `schemaVersion` is returned in `meta` of the report endpoint and belongs to the stored run document contract.
- Rows never contain internal UUIDs, emails, or free-text record content.

### Stable metric names

The metric definitions are in [`README.md`](README.md). Current column keys per report:

| Report | Column keys |
|---|---|
| `organizations` | `organization`, and per permission: `openLeads`, `leadsCreated`, `activeProjects`, `overdueMilestones`, `openTickets`, `ticketsCreated`, `invoicesIssued`, `unpaidInvoices` |
| `crm` | `organization`, `totalLeads`, `openLeads`, `createdInPeriod`, `wonOfCreated`, `lostOfCreated`, … |
| `projects` | `organization`, `totalProjects`, `planned`, `active`, `onHold`, `completed`, `cancelled`, `milestones`, `milestonesCompleted`, `overdueMilestones`, `milestonesCompletedInPeriod` |
| `support` | `organization`, `createdInPeriod`, `resolvedInPeriod`, `open`, `pending`, `averageResolutionSeconds`, … |
| `commercial` | `organization`, `currency`, `invoicesIssued`, `invoiced`, `received`, `refunded`, `outstanding`, `overdue` |

`server/src/analytics/reports.ts` is the source of truth for the full list. Stage-history metrics (`entered`, `exited`, transitions, conversions, completed and current stays) are available in the CRM analytics JSON and are not yet a CSV report.

## 4. Future adapter boundary

A future phase may add an adapter such as a scheduled export to object storage or a pull endpoint with a service identity. It must:

- run as a named staff identity (or a future service identity with explicit organization memberships), never as a superuser;
- call `buildReport` (the same function the endpoints use) and serialize the resulting DTO; never issue its own SQL against business tables;
- keep the audit event per export and the 500-row cap per report, or introduce pagination with the same authorization on every page;
- deliver over an authenticated channel, with credentials stored outside the repository.

Not planned without a separate security review: direct warehouse replication, row-level exports of business tables, and BI-tool-authored queries.

## 5. What is explicitly not provided

- No BI connector, ODBC/JDBC endpoint, or warehouse.
- No API keys or service accounts for analytics (staff session auth only).
- No streaming or change-data-capture feed. See the real-time decision in `docs/architecture/analytics-hardening.md`.
