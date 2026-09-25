# CRM data ownership (P5E)

P5E is the tenant-isolation foundation for Super Science and Tech CRM data. It is not the Client Portal, not Agency OS, and not a billing or project system.

P5C answers: **what can this staff user do?**

P5E answers: **which organization data can this staff user access?**

Both checks are required. RBAC is unchanged.

## Why Staff User A cannot access Organization B

1. `requireStaffAuth` loads memberships from `staff_user_organizations` joined to `organizations` with `status = 'ACTIVE'`.
2. CRM queries filter `organization_id IS NULL OR organization_id = ANY(authorized ids)`.
3. Object reads and nested writes (`/leads/:id/activities`) hide out-of-scope parents as **404**.
4. Create bodies may include `organizationId` only when that id is already in the authenticated membership list. Query parameters are ignored.

Knowing a UUID is not authorization.

## Organization model

`organizations` is the first-class tenant boundary.

| Field | Notes |
| --- | --- |
| `id` | UUID |
| `name` | Display name |
| `slug` | Unique, lowercase identifier |
| `status` | `ACTIVE` or `DISABLED` |
| `created_at` / `updated_at` | `timestamptz` |

There are no billing, plan, or subscription fields.

`DISABLED` organizations remain in the table. Memberships to them do not grant CRM access until the organization is `ACTIVE` again.

## Chosen ownership model

Company is **not** the tenant. Existing `company_id` / `contact_id` / `lead_id` links are CRM relationships, not isolation boundaries. Those foreign keys stay nullable (`ON DELETE SET NULL`).

Direct `organization_id` is added to:

- `companies`
- `contacts`
- `leads`
- `project_inquiries`

`activities` inherit scope from the parent lead. They do not store `organization_id`.

```
Organization
    ├── Company
    ├── Contact
    ├── Lead
    │     └── Activity
    └── ProjectInquiry
```

`organization_id` is **nullable**. `NULL` is the shared intake / unassigned pool. It is not a fake customer.

## Staff organization scope

Membership is many-to-many:

`staff_user_organizations (staff_user_id, organization_id)`

- Primary key prevents duplicate membership.
- Deleting a staff user or organization cascades membership rows.
- There is no per-organization role. P5C roles stay global.

`ADMIN` is not an all-organizations role. An administrator with no memberships sees only unassigned records.

A staff user may belong to zero, one, or several organizations.

Create ownership (`resolveCreateOrganizationId`):

| Memberships | Requested `organizationId` | Result |
| --- | --- | --- |
| one | omitted | that organization |
| one or more | in membership | that organization |
| any | not in membership | 400 |
| none | omitted | `NULL` (unassigned) |
| more than one | omitted | 400 |

The server derives scope from the session. Clients cannot widen it.

## Public intake

`POST /api/v1/project-inquiries` stays public. The schema is `.strict()` and has no `organizationId`.

Public matching uses only unassigned rows (`organization_id IS NULL`) for company name, contact email, and open lead email. A public inquiry never attaches to a tenant-owned record and never writes an organization id.

If no legitimate organization can be determined — the current case for every website inquiry — the inquiry, company, contact, and lead stay in the unassigned intake pool.

## Authorization flow

```
StaffUser
    ↓ P5B session
requireStaffAuth                 → 401 if no ACTIVE session
    ↓ load staffOrganizationIds
requirePermission(crm.*|staff.*) → 403 if the permission is missing
    ↓
CRM service + repository scope   → 404 if the object is out of scope
```

Central helpers live in `server/src/auth/crmScope.ts`:

- `loadStaffOrganizationIds`
- `crmScopeFromIds`
- `recordIsVisible`
- `resolveCreateOrganizationId`

Controllers pass that scope into services. Repositories apply it in SQL.

## Status codes

| Case | Status |
| --- | --- |
| No session, expired, revoked, or DISABLED staff | 401 |
| Authenticated without the CRM/staff permission | 403 |
| Object exists in another organization, or does not exist | 404 |
| `organizationId` / foreign key outside authorized scope on create | 400 |

Object-level cross-tenant access returns **404**, not 403, so callers cannot enumerate foreign records.

## Administrative control

Protected by `requireStaffAuth` + `requirePermission("staff.users.manage")` (ADMIN only):

| Method | Path |
| --- | --- |
| GET | `/api/v1/organizations` |
| POST | `/api/v1/organizations` |
| POST | `/api/v1/staff/users/:id/organizations` |
| DELETE | `/api/v1/staff/users/:id/organizations/:organizationId` |

MANAGER still has `staff.users.read` only. Membership is not a MANAGER operation. There is no organization UI.

`GET /api/v1/auth/me` may include `organizations: [{ id, name, slug }]`. That list is not authoritative. The server reloads memberships on every request.

## Database constraints and indexes

Constraints:

- `organizations.slug` unique
- `organizations.status` in `ACTIVE` / `DISABLED`
- CRM `organization_id` FK to `organizations` `ON DELETE RESTRICT`
- `staff_user_organizations` composite primary key
- Contact email unique per organization: `(lower(email), organization_id)` where org is not null
- Contact email unique in the intake pool: `lower(email)` where org is null

The old global `contacts.email` unique constraint is removed so the same email can exist in two tenants and still exist once in the unassigned pool.

Indexes added for the scoped list/filter pattern:

- `companies_organization_id_idx`
- `contacts_organization_id_idx`
- `leads_organization_id_idx`
- `project_inquiries_organization_id_idx`
- `staff_user_organizations_organization_id_idx`

Existing lead/contact/company relationship indexes remain. No extra covering indexes were added; current queries are `WHERE organization_id IS NULL OR organization_id = ANY($1)`.

## Existing data

Migration `004_crm_ownership.sql` adds nullable `organization_id` columns. Existing rows stay `NULL`. No organization rows are seeded. No customer identity is invented.

## Future Client Portal path

P6 adds `client_users` and `client_user_organizations`. That membership is separate from `staff_user_organizations`. Client users should receive namespaced permissions such as `portal.projects.read` for future portal resources. Do not reuse staff cookies. Do not treat `/auth/me` or `/client/auth/me` organization metadata as a grant. Future Projects, Files, Contracts, Proposals, Invoices, and Support rows should carry `organization_id` or inherit it from a parent that already has one. See [client-identity.md](client-identity.md).

## Not in this phase

Client Portal, client authentication, client users, Agency OS, projects, files, contracts, invoices, MFA, password reset, durable audit, production IAM, and AI Ops.
