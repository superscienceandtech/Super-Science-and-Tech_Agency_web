# Staff workspace

The staff workspace is the authenticated operations UI at `/staff`. It is separate from the public site and from the client portal.

## Boundaries

| Surface | Session cookie | Sign-in |
| --- | --- | --- |
| Public site | none | none |
| Client portal | `sst_client_session` | `/portal/login` |
| Staff workspace | `sst_staff_session` | `/staff/login` |

A client cookie cannot authorize staff routes. A staff cookie cannot authorize client routes. The browser does not store the session token.

Staff routes are `noindex, follow`. `robots.txt` disallows `/staff`. Authenticated staff pages are not prerendered.

## Routes

`/staff/login`, `/staff`, `/staff/leads`, `/staff/leads/:id`, `/staff/companies`, `/staff/companies/:id`, `/staff/contacts`, `/staff/contacts/:id`, `/staff/activities`, `/staff/organizations`, `/staff/users`, `/staff/users/:id`. Any other `/staff/*` path renders the staff 404.

## Data

The workspace calls the existing CRM and staff APIs. It does not query the database.

| View | API |
| --- | --- |
| Session | `GET /api/v1/auth/me` |
| Leads | `GET/POST /api/v1/leads`, `GET/PATCH /api/v1/leads/:id` |
| Activities | `GET/POST /api/v1/leads/:id/activities` |
| Companies | `GET/POST /api/v1/companies` |
| Contacts | `GET/POST /api/v1/contacts` |
| Staff | `GET /api/v1/staff/users`, `GET /api/v1/staff/users/:id`, status and role routes from P5D |
| Organization directory | `GET /api/v1/organizations` when `staff.users.manage` is present |

Company and contact detail pages resolve a record from the authorized list. An id outside that list is shown as unavailable. There is no company or contact delete, and no lead organization reassignment.

Activity notes omit `createdBy`. The server records the actor. Status-change activities remain the ones the lead service writes.

## Permissions

Navigation hides destinations the session cannot read. The API still enforces RBAC.

`VIEWER` reads CRM records. `STAFF` can also create activities. `SALES` can create and update CRM records. `MANAGER` can read the staff directory. `ADMIN` can manage staff and see the organization directory. Organization membership, not the admin role, decides which CRM rows are visible. Unassigned intake (`organization_id` null) stays visible to authorized CRM readers. Disabled organizations are not active memberships.

## Dashboard

Counts and status totals are computed from the lists the account is allowed to read. Recent activity is loaded only for the three newest accessible leads. There is no analytics service.

## Not in this workspace

Billing, contracts, invoices, payments, support, analytics, notifications, client upload, MFA, password reset, enterprise IAM, and AI operations are not part of the staff workspace.
