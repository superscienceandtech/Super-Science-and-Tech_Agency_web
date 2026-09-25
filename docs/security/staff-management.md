# Staff management control plane (P5D)

This is the internal administrative API for Super Science and Tech staff accounts. It is not a staff UI, Client Portal, Agency OS, or a full audit platform.

Authentication remains P5B. Authorization remains P5C. This phase adds directory, status, and role-lifecycle operations on those layers.

## Staff lifecycle

`staff_users.status` is reused from P5B:

| Status | Meaning |
| --- | --- |
| `ACTIVE` | May authenticate and use granted permissions |
| `DISABLED` | Cannot log in. Existing sessions are revoked. |

Staff users are never physically deleted. New users created with `staff:create` still receive **no role**.

## Permissions

Unchanged from P5C:

| Permission | Who | What |
| --- | --- | --- |
| `staff.users.read` | MANAGER, ADMIN | List and read safe staff metadata |
| `staff.users.manage` | ADMIN | Assign/remove roles, enable/disable accounts |

MANAGER cannot mutate staff. Knowing a UUID does not grant access.

## APIs

All of these sit behind `STAFF_ROUTES_ENABLED` and `requireStaffAuth`.

| Method | Path | Permission |
| --- | --- | --- |
| GET | `/api/v1/staff/users` | `staff.users.read` |
| GET | `/api/v1/staff/users/:id` | `staff.users.read` |
| PATCH | `/api/v1/staff/users/:id/status` | `staff.users.manage` |
| POST | `/api/v1/staff/role-assignments` | `staff.users.manage` |
| DELETE | `/api/v1/staff/users/:id/roles/:roleKey` | `staff.users.manage` |
| GET | `/api/v1/organizations` | `staff.users.manage` |
| POST | `/api/v1/organizations` | `staff.users.manage` |
| POST | `/api/v1/staff/users/:id/organizations` | `staff.users.manage` |
| DELETE | `/api/v1/staff/users/:id/organizations/:organizationId` | `staff.users.manage` |

List query: `page` (default 1), `limit` (default 20, max 100). Response:

```json
{ "data": [ { "id": "...", "email": "...", "displayName": "...", "status": "ACTIVE", "createdAt": "...", "updatedAt": "...", "lastLoginAt": null, "roles": ["SALES"] } ], "meta": { "page": 1, "limit": 20, "total": 3 } }
```

Detail adds `permissions`. Password hashes, session tokens, and session hashes are never returned.

Status body:

```json
{ "status": "DISABLED" }
```

Role assignment body is unchanged:

```json
{ "staffUserId": "<uuid>", "roleKey": "SALES" }
```

Unknown fields are rejected. Clients cannot create roles or permissions.

## Role management

P5C `POST /staff/role-assignments` is the only assign path. P5D adds `DELETE /staff/users/:id/roles/:roleKey`.

Authorization is always loaded from the database on each request. Role changes do not live in the session cookie.

## Account status and sessions

Disabling a user:

1. Rejects self-disable (`409`)
2. Rejects disabling the last active ADMIN (`409`)
3. Sets `status = DISABLED`
4. Revokes every unrevoked `staff_sessions` row for that user
5. Logs `STAFF_DISABLED`

A disabled user cannot log in (`401`, same generic credentials error). A revoked session cookie also returns `401` on `/auth/me` and CRM routes.

Re-enable sets `ACTIVE` and logs `STAFF_ENABLED`. The previous cookie stays revoked. The user must log in again.

## Last-admin and self-protection

The system must keep at least one `ACTIVE` staff user with the `ADMIN` role.

Blocked with `409 CONFLICT`:

- Disabling your own account
- Removing `ADMIN` from the last active administrator (including self-demotion when you are the last)
- Disabling the last active administrator

Allowed:

- Removing `ADMIN` from an extra administrator when another active ADMIN remains
- Disabling a non-last administrator

## Security events

Structured logs only (not an immutable audit store):

| Event | When |
| --- | --- |
| `STAFF_VIEWED` | Authorized detail read |
| `ROLE_ASSIGNED` | Role assigned (P5C) |
| `STAFF_ROLE_REMOVED` | Role removed |
| `STAFF_DISABLED` | Account disabled |
| `STAFF_ENABLED` | Account re-enabled |
| `AUTHORIZATION_DENIED` | Missing permission |
| `ORGANIZATION_CREATED` | Organization created |
| `STAFF_ORGANIZATION_ASSIGNED` | Staff membership added |
| `STAFF_ORGANIZATION_REMOVED` | Staff membership removed |

Fields: `requestId`, `staffUserId`, `actorStaffUserId`, `roleKey` as relevant. Never passwords, tokens, or hashes.

Persistent audit history is future work.

## CLI

```bash
npm run staff:create -- --email you@example.com --password 'a-long-passphrase' --name 'Your Name'
npm run staff:assign-role -- --email you@example.com --role ADMIN
npm run staff:remove-role -- --email you@example.com --role SALES
```

Local operator tools. They validate existing users and system role keys only. They do not print secrets.

## Operational safeguards

- No public staff registration
- No staff UI in this phase
- Staff directory is not a public API
- Production still defaults staff routes off
- HTTPS and Secure cookies remain required for production authentication

## Remaining limitations

- No admin dashboard
- No staff invite / password reset / MFA
- No immutable audit log
- No Client Portal or Agency OS
- Directory list is paginated but not a search engine
- Last-admin protection counts the `ADMIN` role only
