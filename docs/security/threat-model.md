# Threat model

This document describes the current Super Science and Tech attack surface after P5B. It is not a penetration-test report and does not claim that risks are eliminated.

P5A is production security hardening of the public site and Lead & CRM foundation. P5B adds staff authentication. Authorization, Client Portal, and Agency OS are not implemented.

## 1. Public website

| | |
| --- | --- |
| **Asset** | Public marketing site, intake UI, prerendered HTML, SEO metadata |
| **Threat** | Defacement, XSS, clickjacking, content spoofing, leaking future CRM data into the browser |
| **Attack vector** | Malicious HTML/JS in third-party assets; injecting user text into the DOM; framing the site; confusing success copy |
| **Mitigation** | No third-party runtime scripts. React text rendering (no `dangerouslySetInnerHTML`). Self-hosted fonts. Preview/dev headers for nosniff, referrer, frame deny, permissions. Intake success copy is static and appears only after HTTP 2xx. |
| **Current status** | Partially mitigated |
| **Remaining risk** | Production headers depend on the future HTTPS host. Preview CSP is not equivalent to production headers. Inline Organization JSON-LD requires `'unsafe-inline'` or a hash in any site CSP. |

## 2. Project inquiry endpoint

| | |
| --- | --- |
| **Asset** | `POST /api/v1/project-inquiries` and stored inquiries/leads |
| **Threat** | Spam, payload abuse, stored XSS via inquiry text, false “received” claims |
| **Attack vector** | Untrusted JSON; bots; oversized bodies; unexpected fields; script-like names/descriptions |
| **Mitigation** | Zod `.strict()` schemas, 32 KB body limit, honeypot `website`, optional `formStartedAt` timing, per-route rate limit, CORS/origin allowlist, parameterized SQL, files excluded from the payload |
| **Current status** | Partially mitigated |
| **Remaining risk** | In-memory rate limits do not share state across processes. Determined senders can still submit valid inquiries. No CAPTCHA. Attachments are not uploaded; a user who expects file delivery can be disappointed, but the UI does not claim the file arrived. |

## 3. CRM API

| | |
| --- | --- |
| **Asset** | Leads, companies, contacts, activities |
| **Threat** | Unauthorized read/write of customer data if staff routes are reachable |
| **Attack vector** | Binding the API to a public interface; reverse-proxying `/api/v1` wholesale; stolen staff password or session cookie |
| **Mitigation** | Default bind `127.0.0.1`. Production default `STAFF_ROUTES_ENABLED=false`. Production refuses staff routes unless the API host is loopback. Disabled staff routes return 404. Enabled staff routes require an active session. See [staff-api.md](staff-api.md) and [authentication.md](authentication.md). |
| **Current status** | Partially mitigated |
| **Remaining risk** | Stolen staff sessions remain valuable within that user's permissions and organization memberships. Unassigned intake rows are visible to any staff member who has the matching CRM permission. See [authorization.md](authorization.md) and [data-ownership.md](../architecture/data-ownership.md). |

## 4. PostgreSQL

| | |
| --- | --- |
| **Asset** | Inquiry and CRM rows |
| **Threat** | Unauthorized query access, SQL injection, destructive resets, public port exposure |
| **Attack vector** | String-built SQL; publishing `5432`/`5433`; using development credentials in production; running `db:reset` against production |
| **Mitigation** | Parameterized queries only. `db:reset` refused when `NODE_ENV=production`. Compose publishes `127.0.0.1:5433` only. Credentials come from the environment. |
| **Current status** | Partially mitigated |
| **Remaining risk** | Compose still uses a well-known local username/password. That pair must never be used outside local development. Production must keep Postgres on a private network with unique credentials, TLS, backups, and least-privilege roles. Those production controls are not implemented here. |

## 5. Environment variables

| | |
| --- | --- |
| **Asset** | Database URL, bind address, CORS list, `AUTH_SESSION_SECRET` |
| **Threat** | Committed secrets, leaked `.env`, hardcoded credentials |
| **Attack vector** | Accidental `git add`; copying production values into docs or tests |
| **Mitigation** | `.env` and `.env.*` are gitignored except `.env.example`. Example file uses placeholders. Startup validation fails if required values are missing. |
| **Current status** | Partially mitigated |
| **Remaining risk** | A developer can still paste real secrets into a tracked file. There is no CI secret scanner in this phase. |

## 6. Development server

| | |
| --- | --- |
| **Asset** | Vite HMR, local API, local Postgres |
| **Threat** | Treating local headers or local credentials as production controls |
| **Attack vector** | Binding Vite or Postgres on all interfaces; assuming preview headers apply after deploy |
| **Mitigation** | API default host is loopback. Compose Postgres is loopback-only. Docs state that Vite headers are local only. |
| **Current status** | Partially mitigated |
| **Remaining risk** | `npm run dev` is not a production server. HMR is intentionally not given a strict CSP. |

## 7. Production deployment

| | |
| --- | --- |
| **Asset** | Future HTTPS site + API + database |
| **Threat** | Cleartext traffic, public database, wildcard CORS, staff API on the internet |
| **Attack vector** | `Internet → PostgreSQL`; `Access-Control-Allow-Origin: *`; enabling staff routes on `0.0.0.0` |
| **Mitigation** | Documented topology: Internet → HTTPS → frontend / API → private PostgreSQL. Production rejects CORS `*`. Production refuses a public bind with staff routes enabled. HSTS is opt-in (`ENABLE_HSTS`) and must not be set unless HTTPS is guaranteed. |
| **Current status** | Documented; not deployed by this repository |
| **Remaining risk** | No host, TLS terminator, WAF, or backup job is configured here. Deployment remains a later phase. |

## 8. Staff authentication

| | |
| --- | --- |
| **Asset** | Staff identities, password hashes, sessions |
| **Threat** | Credential stuffing, session theft, account enumeration, CSRF |
| **Attack vector** | Login brute force; XSS reading a non-HttpOnly token; cross-site POSTs; stolen `AUTH_SESSION_SECRET` |
| **Mitigation** | Argon2id hashes; generic login errors; login rate limits; HttpOnly cookie; HMAC-stored session token; SameSite=Lax plus origin checks on mutations; production Secure cookies. See [authentication.md](authentication.md). |
| **Current status** | Partially mitigated |
| **Remaining risk** | No MFA, no password reset, no full audit log. CSRF still allows missing Origin for non-browser tools. In-memory rate limits do not share across processes. |

## 9. Future Client Portal

| | |
| --- | --- |
| **Asset** | Future client accounts and project files |
| **Threat** | Cross-tenant reads, account takeover |
| **Attack vector** | Not applicable yet — no portal exists |
| **Mitigation** | None implemented |
| **Current status** | Not implemented |
| **Remaining risk** | Full. The public site “Client login” control is still a placeholder. |
