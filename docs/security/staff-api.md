# Staff API limitation

This is the current safety rule for Super Science and Tech CRM staff routes. It is not an authentication system.

## Current status

These routes exist so the P4 domain can be exercised locally:

- `GET/POST /api/v1/leads`
- `GET/PATCH /api/v1/leads/:id`
- `GET/POST /api/v1/companies`
- `GET/POST /api/v1/contacts`
- `GET/POST /api/v1/leads/:id/activities`

They are **unauthenticated**. There is no staff user, password, session, API key, or role check.

Public routes that may be exposed later behind HTTPS:

- `GET /health`
- `GET /api/v1/health`
- `POST /api/v1/project-inquiries`

## Why public exposure is unsafe

If a client can reach a staff route, they can:

- list every lead, company, and contact
- create or alter leads
- write activities

That is a full confidentiality and integrity failure for customer data. Binding the process to `127.0.0.1` only reduces the network path. It does not identify a person.

## Current controls

1. `API_HOST` defaults to `127.0.0.1`.
2. `STAFF_ROUTES_ENABLED` defaults to `true` in development and test, and `false` in production.
3. Production refuses to start if staff routes are enabled and `API_HOST` is not a loopback address.
4. When staff routes are disabled, those paths return the same `NOT_FOUND` contract as any unknown route.
5. A startup warning is logged when staff routes are enabled.

These controls are deployment constraints, not login.

## Required future work (not in this phase)

Before staff routes may be reached from any non-loopback network:

1. **Authentication** — prove who the caller is.
2. **Authorization / RBAC** — decide what that caller may read or change.
3. **Audit logging** — record who changed which lead/contact/company, without storing secrets or full inquiry payloads.

Until those exist, do not reverse-proxy `/api/v1/leads`, `/companies`, or `/contacts` to the public internet.

## Local use

Keep `STAFF_ROUTES_ENABLED=true` and `API_HOST=127.0.0.1` for local development. Do not publish that port.
