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
| Dashboard | `GET /api/v1/staff/dashboard/summary` |
| Leads | `GET/POST /api/v1/leads`, `GET/PATCH /api/v1/leads/:id` |
| Lead assignment | `GET /api/v1/leads/:id/assignees`, `PATCH /api/v1/leads/:id/assignment` |
| Lead activity | `GET/POST /api/v1/leads/:id/activities` |
| Activity feed | `GET /api/v1/activities` |
| Companies | `GET/POST /api/v1/companies`, `GET /api/v1/companies/:id` |
| Contacts | `GET/POST /api/v1/contacts`, `GET /api/v1/contacts/:id` |
| Your organizations | `GET /api/v1/staff/organizations` |
| Staff | `GET /api/v1/staff/users`, `GET /api/v1/staff/users/:id`, status and role routes from P5D |
| Organization directory | `GET /api/v1/organizations` when `staff.users.manage` is present |

Company and contact detail pages load one record by id. The server returns `404` for an id outside the caller's scope, so the page cannot tell "missing" from "not yours". Company detail lists related contacts and leads through the `companyId` list filter. There is no company or contact delete, and no lead organization reassignment.

Activity notes omit `createdBy`. The server records the acting staff user. The UI shows the actor's display name, or "System" for intake and legacy rows. Actor ids are not sent to the browser.

## Lists, search and paging

Every list is paged, searched and filtered on the server. The browser never loads a full table to filter it.

| List | Filters |
| --- | --- |
| Leads | `q` (name, email, company), `status`, `owner` (`me`, `unassigned`, or a staff id), `organizationId`, `createdFrom`, `createdTo` |
| Companies | `q` (name), `organizationId`, `createdFrom`, `createdTo` |
| Contacts | `q` (name, email, company), `organizationId`, `companyId` |
| Activities | `leadId`, `type`, `organizationId`, `from`, `to` |

Page size is 20. Changing a filter returns to page 1. The pager shows the real total from the server.

## Organization context

The scope bar on the dashboard, leads, companies, contacts and activities pages offers "All accessible records", "Unassigned intake", and each active membership. The choice is React state only. It is sent as `organizationId`. The server intersects it with the caller's active memberships. An organization outside that set returns an empty result, not a wider one. The context is not a security boundary.

## Lead assignment

Sessions with `crm.leads.assign` see an assignment form on lead detail. The options come from `GET /leads/:id/assignees`. Only active staff who can read leads in that lead's organization are listed. The server validates the chosen owner again. The lead facts show "Assigned to".

## Forms

Create, status, assignment and activity forms validate in the browser and on the server. The submit button is disabled while a request is in flight, and a second submit is ignored. On success the form resets and a status message is announced. On error the typed values stay and the message is shown with `role="alert"`.

## Permissions

Navigation hides destinations the session cannot read. The API still enforces RBAC.

`VIEWER` reads CRM records. `STAFF` can also create activities. `SALES` can create and update CRM records and assign leads. `MANAGER` can assign leads and read the staff directory. `ADMIN` can assign leads, manage staff and see the organization directory. Organization membership, not the admin role, decides which CRM rows are visible. Unassigned intake (`organization_id` null) stays visible to authorized CRM readers. Disabled organizations are not active memberships.

## Dashboard

`GET /staff/dashboard/summary` returns counts computed in SQL over the records the account can read in the selected context: leads by each of the seven statuses, assigned, unassigned and "assigned to me", plus company and contact totals, the five newest leads and the five newest activities. Company, contact and activity figures are `null` when the session lacks the matching read permission, and the UI hides them. There is no analytics service and no estimated figure.

## Staff directory

The directory shows each account's status, roles, last sign-in and, for callers with `staff.users.manage`, organization memberships. Staff detail adds the effective permissions derived from roles. Permissions cannot be edited individually. There is no staff delete.

## Not in this workspace

Billing, contracts, invoices, payments, support, analytics, notifications, client upload, MFA, password reset, enterprise IAM, and AI operations are not part of the staff workspace.
