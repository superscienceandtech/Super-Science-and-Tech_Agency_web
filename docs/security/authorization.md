# Staff authorization (P5C)

This is the staff RBAC layer for the Super Science and Tech CRM API. It sits on top of P5B authentication. It is not Client Portal authorization, Agency OS, MFA, or a staff admin UI.

Authentication answers: who are you?

Authorization answers: what are you allowed to do?

The server enforces both. Frontend checks are not security.

## Architecture

```
StaffUser
    ↓ P5B session cookie
requireStaffAuth          → 401 if no valid ACTIVE session
    ↓
staff_user_roles (DB)
    ↓
roles → role_permissions → permissions
    ↓
requirePermission(key)    → 403 if the permission is missing
    ↓
organization scope (P5E)  → 404 if the record is outside membership
    ↓
route handler
```

Deny by default. A signed-in staff user with no roles can call `/auth/me` and is rejected on every CRM route.

Identity comes only from the P5B server-side session. Roles and permissions come only from the database. Request bodies, query strings, and cookies are never used as an authorization source.

```
server/src/auth/permissions.ts
server/src/auth/roles.ts
server/src/auth/authorizationRepository.ts
server/src/auth/authorization.ts
```

## Roles

| Role | Purpose |
| --- | --- |
| `VIEWER` | Read-only CRM |
| `STAFF` | Read CRM and write activity notes |
| `SALES` | Sales CRM operations. No staff administration |
| `MANAGER` | All current CRM operations plus `staff.users.read` |
| `ADMIN` | Every permission, including role assignment |

These are system roles seeded by migration `003_staff_rbac.sql`. Multiple roles on one user are allowed. Effective permissions are the union.

## Permissions

Only keys that match operations that exist today:

| Permission | Used by |
| --- | --- |
| `crm.leads.read` | `GET /leads`, `GET /leads/:id` |
| `crm.leads.create` | `POST /leads` |
| `crm.leads.update` | `PATCH /leads/:id` |
| `crm.companies.read` | `GET /companies` |
| `crm.companies.create` | `POST /companies` |
| `crm.contacts.read` | `GET /contacts` |
| `crm.contacts.create` | `POST /contacts` |
| `crm.activities.read` | `GET /leads/:id/activities` |
| `crm.activities.create` | `POST /leads/:id/activities` |
| `staff.users.read` | `GET /staff/users`, `GET /staff/users/:id` |
| `staff.users.manage` | Role assignment/removal and staff status changes. See [staff-management.md](staff-management.md). |

There are no delete CRM endpoints, so there are no `*.delete` permissions.

## Permission matrix

| Permission | VIEWER | STAFF | SALES | MANAGER | ADMIN |
| --- | --- | --- | --- | --- | --- |
| `crm.leads.read` | ✓ | ✓ | ✓ | ✓ | ✓ |
| `crm.leads.create` | | | ✓ | ✓ | ✓ |
| `crm.leads.update` | | | ✓ | ✓ | ✓ |
| `crm.companies.read` | ✓ | ✓ | ✓ | ✓ | ✓ |
| `crm.companies.create` | | | ✓ | ✓ | ✓ |
| `crm.contacts.read` | ✓ | ✓ | ✓ | ✓ | ✓ |
| `crm.contacts.create` | | | ✓ | ✓ | ✓ |
| `crm.activities.read` | ✓ | ✓ | ✓ | ✓ | ✓ |
| `crm.activities.create` | | ✓ | ✓ | ✓ | ✓ |
| `staff.users.read` | | | | ✓ | ✓ |
| `staff.users.manage` | | | | | ✓ |

Reasoning: the matrix follows the routes that exist, not a future Agency OS. STAFF can record work notes but cannot change lead status or create companies/contacts. SALES can run the sales CRM. MANAGER matches SALES CRM plus a future staff-directory read. ADMIN is the only role that can assign roles.

## Route protection

Every staff CRM route requires `requireStaffAuth` then `requirePermission(...)`.

Public (no staff auth):

- `GET /health`, `GET /api/v1/health`
- `POST /api/v1/project-inquiries`
- `POST /api/v1/auth/login`
- `POST /api/v1/auth/logout`
- `GET /api/v1/auth/me` (401 without a session)

P5A `STAFF_ROUTES_ENABLED` still applies first. When staff routes are off, those paths are 404, including role assignment.

## 401 vs 403

| Case | Status | Code |
| --- | --- | --- |
| No valid session, expired, revoked, or DISABLED user | 401 | `UNAUTHENTICATED` |
| Valid ACTIVE session without the required permission | 403 | `FORBIDDEN` |
| Disallowed Origin | 403 | `ORIGIN_NOT_ALLOWED` |

403 does not name the missing permission.

## Role assignment

Existing P5B staff users keep their passwords and sessions. The migration **does not** attach a role. That is the least-privilege default: they can log in, and CRM calls return 403 until an operator assigns a role.

Local operator (not an HTTP self-service):

```bash
npm run staff:create -- --email you@example.com --password 'a-long-passphrase' --name 'Your Name'
npm run staff:assign-role -- --email you@example.com --role ADMIN
```

Role assignment remains `POST /api/v1/staff/role-assignments`. Status and role removal are documented in [staff-management.md](staff-management.md). Body:

```json
{ "staffUserId": "<uuid>", "roleKey": "SALES" }
```

Unknown roles, missing users, and duplicate assignments return 400. This is not a staff-management product: there is no list/create/disable user API and no role UI.

## GET /auth/me

Authenticated response:

```json
{
  "data": {
    "id": "...",
    "email": "...",
    "displayName": "...",
    "status": "ACTIVE",
    "roles": ["SALES"],
    "permissions": ["crm.leads.read", "..."],
    "organizations": [{ "id": "...", "name": "...", "slug": "..." }]
  }
}
```

The client may hide buttons from this list. The server still authorizes every request.

## Least privilege and escalation

- Roles are not accepted on CRM create/update bodies (Zod `.strict()`).
- Query parameters cannot grant permissions.
- Users cannot assign themselves a higher role without `staff.users.manage`.
- Disabled users fail authentication (401), not authorization.
- Permission constants live in `permissions.ts`. Do not scatter raw strings in new routes.

## How to add a permission

1. Add the key to `PERMISSIONS` in `permissions.ts`.
2. Attach it to the right roles in `ROLE_PERMISSIONS`.
3. Add a matching `INSERT` in a new migration (do not edit applied `003_staff_rbac.sql` on a live database).
4. Put `requirePermission(pool, 'the.key')` on the route after `requireStaffAuth`.
5. Add allow and deny tests.

## How to protect a new staff route

```
router.post('/thing', staffAuth, requirePermission(pool, 'crm.thing.create'), csrf, handler)
```

Never ship a staff route that is only behind `requireStaffAuth`.

## Future Client Portal / Agency OS

Use the same tables. Add namespaced keys (`portal.projects.read`, `finance.invoices.read`) and new roles or role-permission rows. Do not reuse staff cookies for client users. Client identities are a later phase.

## Production requirements

All P5A/P5B controls remain: HTTPS, Secure cookies, `AUTH_SESSION_SECRET`, origin allowlist, CSRF, rate limits, staff routes off the public proxy by default.

Authorization is not complete IAM. Residual risks: no approval workflow; in-memory rate limits; no full audit log. Record-level organization scope is documented in [data-ownership.md](../architecture/data-ownership.md).

## Current limitations

- No staff management UI
- No Client Portal or Agency OS authorization
- No MFA or password reset
- Organization scope exists; Client Portal users do not
- Staff directory and lifecycle APIs exist; there is still no admin UI
- Last-admin protection and session revocation on disable are in [staff-management.md](staff-management.md)
