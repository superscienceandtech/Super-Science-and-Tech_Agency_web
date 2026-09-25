# Security baseline (P5A + P5B)

This is the current security baseline for the public website and Lead & CRM foundation. It is not a certification and does not claim the system is fully secure.

Staff authentication exists (cookie sessions, Argon2id passwords). Staff RBAC exists for current CRM routes. Staff routes must not be publicly exposed. Client Portal does not exist. File uploads are not implemented. Production infrastructure hardening is a later phase. See [authentication.md](authentication.md) and [authorization.md](authorization.md).

## Current protections

- Untrusted public inquiry input is schema-validated (Zod `.strict()`), length-limited, and normalized (trim, lowercased email).
- JSON bodies are capped at 32 KB. Invalid JSON returns `INVALID_JSON` without parser internals.
- `POST /api/v1/project-inquiries` is rate-limited (20 requests / 15 minutes / IP+route in normal operation; global API limiter 120 / minute). `429` includes `Retry-After`.
- Honeypot field `website` is rejected and is not stored as business data. Optional `formStartedAt` must be at least 400 ms in the past when sent.
- CORS origins come from `CORS_ORIGIN`. Unexpected `Origin` values receive `403 ORIGIN_NOT_ALLOWED`. Production rejects `*`. Credentialed CORS uses `credentials: true` with that explicit allowlist, never `*`.
- Requests without an `Origin` header are allowed so local tools and same-host calls still work.
- Express sets `X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options`, `Permissions-Policy`, `Content-Security-Policy` (`default-src 'none'`), and `Cache-Control: no-store`. `X-Powered-By` is disabled.
- HSTS is **not** enabled by default. Set `ENABLE_HSTS=true` only when HTTPS is guaranteed in front of this process.
- SQL uses parameterized queries. User text that looks like SQL is stored as text.
- Production 500 responses do not include stack traces, SQL, or filesystem paths.
- Structured logs record timestamp, level, request id, method, route (no query string), status, and duration. They do not log bodies, passwords, or connection strings.
- `.env` / `.env.*` are gitignored except `.env.example`. Example values are placeholders.
- Docker development Postgres is published on `127.0.0.1:5433` only.
- `db:reset` is refused when `NODE_ENV=production`.
- The website does not use `dangerouslySetInnerHTML`. Inquiry success text is static. Attachments are not transmitted.

## Current limitations

- Staff authentication and CRM RBAC exist; a full staff audit log and ownership scoping do not.
- Rate limits are in-process memory only.
- Vite `server`/`preview` headers are not production headers.
- Site CSP cannot be `script-src 'self'` only until Organization JSON-LD is hashed or moved.
- Compose still uses a well-known **local** Postgres username/password. That pair is not a production secret and must not be reused.
- No automated backups, TLS termination, or host firewall is configured in this repository.
- `TRUST_PROXY` is off by default. Turn it on only behind a single trusted reverse proxy; otherwise clients can spoof `X-Forwarded-For` and bypass IP rate limits.

## Deployment requirements

Do not deploy automatically from this phase.

```
Internet
   ↓ HTTPS
Frontend (static)
   ↓ HTTPS
API (public: health + project-inquiries only)
   ↓ private network
PostgreSQL
```

Never:

```
Internet
   ↓
PostgreSQL
```

The API process should remain on a private address or loopback, with a TLS terminator exposing only:

- `GET /health`
- `GET /api/v1/health`
- `POST /api/v1/project-inquiries`

Staff routes stay off that public proxy until authorization exists and you accept remaining risk. Authentication is required when they are enabled; that is not enough to publish them. See [staff-api.md](staff-api.md) and [authentication.md](authentication.md).

HSTS belongs on the HTTPS terminator, or on the API only after `ENABLE_HSTS=true` and HTTPS is guaranteed.

## Secrets policy

- Do not commit `.env`, `.env.local`, or any real `DATABASE_URL`.
- Do not put passwords, tokens, `AUTH_SESSION_SECRET`, or private keys in source, README, docs, or tests.
- Production credentials must be unique and rotated if they ever appear in a tracked file.
- A local repository search found no API keys, JWT secrets, or private keys in tracked files. Docker Compose contains only the documented local Postgres password for development.

## Database policy

- Application access uses `DATABASE_URL`.
- Queries are parameterized. There is no query builder that concatenates user SQL.
- Migrations are explicit SQL files. The API never auto-syncs or drops schema in production.
- Production Postgres must be on a private network, with automated backups, a retention policy, and restore testing before CRM data is trusted. Those jobs are not implemented here.

## CORS policy

- `CORS_ORIGIN` is a comma-separated allowlist.
- Production must set the real site origin, for example `https://superscience.tech`.
- Development may list local Vite origins.
- `*` is refused in production.

## Rate limiting

| Scope | Window | Limit | Response |
| --- | --- | --- | --- |
| All routes | 60 seconds | 120 | `429 RATE_LIMITED` |
| `POST /api/v1/project-inquiries` | 15 minutes | 20 | `429 RATE_LIMITED` + `Retry-After` |
| `POST /api/v1/auth/login` | 15 minutes | 10 / IP and 10 / email | `429 RATE_LIMITED` + `Retry-After` |

Limits are per process, keyed by IP + method + path. They are a basic abuse brake, not a traffic-management platform.

## Input validation

Unknown fields are rejected. Enums, UUIDs, emails, and `http`/`https` source URLs are checked. Nulls and nested objects in string fields fail validation.

## Logging

Safe request metadata only. Do not log inquiry bodies or `DATABASE_URL`.

## Privacy (facts, not legal claims)

When an inquiry is accepted, the API stores name, email, optional company/phone/industry/timeline/budget/capabilities, project type, problem and related text, consent, source URL, and timestamps. That data exists so the company can respond. There is no retention job and no compliance claim.

Attachments are currently not transmitted or stored.

## Authentication (P5B)

Staff login uses Argon2id password hashes and server-side sessions in an HttpOnly cookie. Details: [authentication.md](authentication.md).

Still not implemented: Client Portal authentication, password reset, MFA, OAuth, ownership scoping.

Authentication in production requires HTTPS, `AUTH_COOKIE_SECURE=true`, and a unique `AUTH_SESSION_SECRET` of at least 32 characters. Do not treat this phase as a complete identity/security program.
