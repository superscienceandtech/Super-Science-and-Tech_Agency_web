# Staff API limitation

Staff CRM routes are for internal use. They require staff authentication **and** an explicit permission. They remain disabled by default in production.

See [authentication.md](authentication.md) and [authorization.md](authorization.md).

## Current status

These routes exist so the CRM domain can be exercised:

- `GET/POST /api/v1/leads`
- `GET/PATCH /api/v1/leads/:id`
- `GET/POST /api/v1/companies`
- `GET/POST /api/v1/contacts`
- `GET/POST /api/v1/leads/:id/activities`

When `STAFF_ROUTES_ENABLED` is true, each of those routes requires `requireStaffAuth` and `requirePermission`. Unauthenticated calls return `401 UNAUTHENTICATED`. Authenticated calls without the permission return `403 FORBIDDEN`.

When staff routes are disabled, those paths return the same `NOT_FOUND` contract as any unknown route.

Public routes:

- `GET /health`
- `GET /api/v1/health`
- `POST /api/v1/project-inquiries`
- `POST /api/v1/auth/login`
- `POST /api/v1/auth/logout`
- `GET /api/v1/auth/me` (401 without a session)

See [authentication.md](authentication.md).

## Why public exposure is still unsafe

Authentication proves a staff user signed in. It does not decide what that user may do. There are no roles yet. If the staff API is reachable on the public internet, any stolen or guessed staff credential is a full read/write of CRM records.

Binding the process to `127.0.0.1` still reduces the network path. It is not a substitute for authorization.

## Current controls

1. `API_HOST` defaults to `127.0.0.1`.
2. `STAFF_ROUTES_ENABLED` defaults to `true` in development and test, and `false` in production.
3. Production refuses to start if staff routes are enabled and `API_HOST` is not a loopback address.
4. When staff routes are disabled, those paths return `NOT_FOUND`.
5. When staff routes are enabled, they require an active session, an `ACTIVE` staff user, and the matching permission.
6. A startup warning is logged when staff routes are enabled.

## Required future work (not in this phase)

1. **Ownership / IDOR scoping** — authorized staff can still read every CRM record.
2. **Audit logging** — record who changed which lead/contact/company, without storing secrets.
3. **Password reset and MFA** — not implemented.

Do not reverse-proxy `/api/v1/leads`, `/companies`, or `/contacts` to the public internet.

## Local use

Keep `STAFF_ROUTES_ENABLED=true` and `API_HOST=127.0.0.1` for local development. Create a staff user with `npm run staff:create` and assign a role with `staff:assign-role`. Staff directory and lifecycle APIs are documented in [staff-management.md](staff-management.md). Do not publish that port.
