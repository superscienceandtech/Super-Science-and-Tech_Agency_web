# Staff authentication (P5B)

This is the staff authentication foundation for the Super Science and Tech CRM API. Authorization / RBAC is a separate layer: [authorization.md](authorization.md). This is not Client Portal login and not a complete identity platform.

Password reset is not implemented yet.

MFA is not implemented. Do not claim MFA protection exists.

## Architecture

Staff authentication is server-managed:

```
StaffUser
    ↓  email + password
Authentication
    ↓  opaque session token
HttpOnly cookie
    ↓  HMAC lookup
StaffSession
    ↓  requireStaffAuth
requirePermission
    ↓
Protected CRM API
```

The browser stores only an opaque cookie. The database stores an HMAC-SHA256 of the session token, never the raw token. Passwords are stored as Argon2id hashes. The session token is not written to `localStorage` and is never returned in JSON.

Layout:

```
server/src/auth/
  domain.ts
  password.ts
  sessionToken.ts
  cookie.ts
  validation.ts
  staffUserRepository.ts
  sessionRepository.ts
  authService.ts
  requireStaffAuth.ts
  csrf.ts
  loginRateLimit.ts
  routes via server/src/routes/v1.ts
```

There is no public staff registration. Create users locally with:

```bash
npm run staff:create -- --email you@example.com --password 'a-long-passphrase' --name 'Your Name'
```

That command prints the email and id. It does not print the password or hash.

## Staff user

`staff_users` fields:

| Field | Notes |
| --- | --- |
| `id` | UUID |
| `created_at` / `updated_at` | `timestamptz` |
| `email` | Canonical: trim + lowercase. Unique. |
| `password_hash` | Argon2id. Never plaintext. |
| `display_name` | Short label |
| `status` | `ACTIVE` or `DISABLED` |
| `last_login_at` | Set only after a successful login |

Roles are not stored. Authorization is a later phase.

## Password hashing

Library: `@node-rs/argon2`, algorithm Argon2id.

| Parameter | Production / development | Test |
| --- | --- | --- |
| `memoryCost` | 19,456 KiB | 4,096 KiB |
| `timeCost` | 2 | 1 |
| `parallelism` | 1 | 1 |

The cheaper test profile exists only so API tests can run in reasonable time. It is not a production setting.

Verification uses the library `verify` function. Missing users still run a dummy Argon2 verify so a missing account does not take an obviously cheaper path than a wrong password.

Never use SHA-256, reversible encryption, or a hand-rolled hash for password storage.

## Password policy

Server-enforced on staff creation:

- minimum 12 characters
- maximum 128 characters
- empty passwords rejected

Login validation only requires a non-empty password so a short password does not leak whether the account exists. Client-side checks are not security.

## Session model

`staff_sessions`:

| Field | Notes |
| --- | --- |
| `id` | UUID |
| `staff_user_id` | FK to `staff_users`, `ON DELETE CASCADE` |
| `token_hash` | HMAC-SHA256(`AUTH_SESSION_SECRET`, token), unique |
| `created_at` | |
| `expires_at` | Absolute expiry |
| `last_seen_at` | Updated on successful authentication |
| `revoked_at` | Set on logout |

Token: 32 random bytes, base64url, sent only in the cookie.

Default lifetime: **43,200 seconds (12 hours)** via `AUTH_SESSION_TTL_SECONDS`.

Idle timeout is **not** implemented. `last_seen_at` is recorded for later use. A session remains valid until `expires_at` or `revoked_at`.

Logout revokes the current session and clears the cookie. Calling logout again is safe and returns 204. There is no global “log out every device” UI.

There is no `/auth/refresh` endpoint. Log in again after expiry.

## Cookie policy

Cookie name: `sst_staff_session` (`AUTH_COOKIE_NAME`).

| Attribute | Value |
| --- | --- |
| `HttpOnly` | always |
| `Path` | `/` |
| `SameSite` | `Lax` by default (`AUTH_COOKIE_SAMESITE`) |
| `Max-Age` | session TTL |
| `Secure` | required `true` in production; may be `false` on local HTTP |

Production authentication requires HTTPS. `AUTH_COOKIE_SECURE` defaults to true when `NODE_ENV=production` and the process refuses to start if it is false.

Development over `http://127.0.0.1` must leave `Secure` off or the browser will not store the cookie.

`SameSite=None` is refused unless `Secure` is true.

## CSRF strategy

Cookie sessions are CSRF-sensitive. SameSite=Lax is not enough by itself.

Current defenses, used together:

1. **SameSite=Lax** — ordinary cross-site POSTs from other sites do not include the cookie in modern browsers.
2. **CORS + origin allowlist** — unexpected `Origin` values receive `403 ORIGIN_NOT_ALLOWED`. `credentials: true` is paired with explicit origins, never `*`.
3. **`requireTrustedMutation`** on login, logout, and staff writes — if `Origin` is present, it must be allowlisted.

Requests that omit `Origin` (curl, API tests) are allowed so non-browser tools still work. That is a documented trade-off, not a claim that CSRF is solved for every client.

A synchronizer CSRF token is not issued yet because there is no staff browser UI in this phase. Add one when a staff frontend exists if it performs cross-origin credentialed writes.

## Endpoints

| Method | Path | Auth | Notes |
| --- | --- | --- | --- |
| POST | `/api/v1/auth/login` | public | Sets cookie. Generic errors. Rate limited. |
| POST | `/api/v1/auth/logout` | public | Revokes session if present. Always 204. |
| GET | `/api/v1/auth/me` | session | Safe user: `id`, `email`, `displayName`, `status`, plus roles, permissions, and organization `{ id, name, slug }` memberships. |
| GET | `/health`, `/api/v1/health` | public | |
| POST | `/api/v1/project-inquiries` | public | Unchanged. |
| Staff CRM routes | `/api/v1/leads` etc. | staff session | Also still gated by `STAFF_ROUTES_ENABLED`. |

Login success response contains only the public staff user. It does not contain `passwordHash`, the session token, or secrets.

Invalid credentials always return:

```json
{ "error": { "code": "INVALID_CREDENTIALS", "message": "Invalid email or password." } }
```

Disabled users receive the same message. `lastLoginAt` is not updated on failure.

Unauthenticated staff or `/auth/me` calls return `401 UNAUTHENTICATED` without internal detail.

## Rate limiting

`POST /api/v1/auth/login` has an extra limiter (in addition to the global 120 / minute):

| Key | Window | Default max |
| --- | --- | --- |
| Client IP | 15 minutes | 10 |
| Normalized email | 15 minutes | 10 |

Response: `429 RATE_LIMITED` + `Retry-After`.

This is a temporary throttle, not an account lockout. It does not permanently disable a staff user after a few failures.

Limits are in-process memory only.

## Environment variables

| Variable | Purpose |
| --- | --- |
| `AUTH_SESSION_SECRET` | Required. ≥32 characters. HMAC key for session token hashing. Unique per environment. |
| `AUTH_SESSION_TTL_SECONDS` | Absolute session lifetime. Default `43200`. |
| `AUTH_COOKIE_NAME` | Default `sst_staff_session`. |
| `AUTH_CLIENT_COOKIE_NAME` | Default `sst_client_session`. Must differ from the staff cookie. |
| `AUTH_COOKIE_SECURE` | Default true in production, false otherwise. Production must be true. |
| `AUTH_COOKIE_SAMESITE` | `Lax` (default), `Strict`, or `None`. |
| `STAFF_ROUTES_ENABLED` | Still defaults off in production. When on, routes require authentication. |
| `CORS_ORIGIN` | Explicit allowlist. Never `*` with credentialed cookies in production. |

Never commit a real `AUTH_SESSION_SECRET`.

## Production requirements

Authentication is **not** production-ready until all of the following are true:

- The API is reached only over HTTPS.
- `AUTH_COOKIE_SECURE=true` (enforced when `NODE_ENV=production`).
- `AUTH_SESSION_SECRET` is a unique, high-entropy secret, not the example placeholder.
- PostgreSQL is on a private network with unique credentials and backups (not implemented in this repo).
- Staff routes remain off any public reverse proxy unless that proxy also requires the staff session and you accept the remaining authorization gap.
- Rate limits and origin allowlists are configured for the real site origin.

HSTS remains opt-in (`ENABLE_HSTS`) and belongs on the HTTPS terminator.

## Logging

Existing structured logs may record:

- `LOGIN_SUCCESS` with `staffUserId` and `requestId`
- `LOGIN_FAILURE` with `requestId` only (no email)
- `LOGOUT` with `staffUserId` and `requestId`

They must not record passwords, session tokens, or `AUTH_SESSION_SECRET`. HTTP logs still record method, route without query string, status, and duration.

This is not a full audit-log system.

## Current limitations

- No RBAC, roles, or permission checks. Any authenticated `ACTIVE` staff user can use every enabled staff route.
- No Client Portal and no client users.
- Password reset is not implemented yet.
- MFA is not implemented.
- No OAuth / social login / external IdP.
- No session-management UI or global logout dashboard.
- No staff login page in the public website. This phase is backend authentication.
- In-memory rate limits do not share state across processes.
- Missing `Origin` is still accepted for mutations so curl and tests work.

## P5A control preserved

Production still defaults `STAFF_ROUTES_ENABLED=false`. Production still refuses to enable staff routes unless `API_HOST` is loopback. When staff routes are disabled they return the same `404 NOT_FOUND` as unknown routes. Enabling them now requires a valid staff session in addition to that switch.
