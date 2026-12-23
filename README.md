<<<<<<< HEAD
# Super Science and Tech — website

Public website for Super Science and Tech and its Technology & Engineering Agency. The site presents solutions, the capability system, industries, work, research, products, technology and company information, and collects project briefs through an intake form.

The content policy is evidence-first: no invented clients, testimonials, metrics, products or research results. Placeholder sections say so explicitly.

## Project status

- P0: honest intake, native `<dialog>`, skip link, keyboard and focus behavior.
- P1: typed content modules, component architecture, tokenized CSS.
- P2: React Router public routes, content-driven detail pages, breadcrumbs, route metadata, sitemap generation, prerendered HTML.
- P3: production hardening — readable type, touch targets, self-hosted Manrope, route error boundary, SEO/social-card honesty, preview security headers.
- P4: Lead & CRM foundation — Express API, PostgreSQL, project inquiry → lead.
- P5A: production security hardening — API headers, CORS, staff-route isolation, threat model.
- P5B: staff authentication foundation — StaffUser, Argon2id passwords, server-side sessions, HttpOnly cookie.
- P5C: staff RBAC — roles, permissions, server-side `requirePermission`.
- P5D: staff management control plane — directory, status, role lifecycle, last-admin protection.
- P6–P9: client identity, portal resources, private file storage, and the client portal.
- P10 (current): staff operations workspace at `/staff`. Billing, contracts, invoices, payments, support, analytics, notifications, and AI operations are not implemented.

**The intake form claims receipt only after `POST /api/v1/project-inquiries` returns 2xx.** When `VITE_INTAKE_ENDPOINT` is empty, the form still uses the honest mailto fallback: **Brief prepared / not yet sent**.

CRM setup, entities, and API notes: [docs/crm/README.md](docs/crm/README.md).

Security docs: [docs/security/security-baseline.md](docs/security/security-baseline.md), [docs/security/authentication.md](docs/security/authentication.md), [docs/security/authorization.md](docs/security/authorization.md), [docs/security/staff-management.md](docs/security/staff-management.md), [docs/security/threat-model.md](docs/security/threat-model.md), [docs/security/staff-api.md](docs/security/staff-api.md).

Client portal: `/portal`. Staff workspace: `/staff`. See [docs/architecture/staff-workspace.md](docs/architecture/staff-workspace.md).

## Architecture

Routed React application. Primary navigation uses real paths; hash anchors remain only for same-page targets such as `#main` and `#top`.

```
index.html            document shell, default SEO meta, Organization JSON-LD
public/               favicon.svg, robots.txt, site.webmanifest, generated sitemap.xml
scripts/              generate-sitemap.ts, prerender.ts
src/
  main.tsx            React root + BrowserRouter
  entry-server.tsx    StaticRouter render for prerender
  routes.tsx          public route table (eager — keeps prerender complete)
  App.tsx             shell, intake provider, header/footer/modal, error boundary
  pages/              Home, Solutions, Capabilities, Industries, Work,
                      Research, Products, Technology, Company, Contact, NotFound
  content/            typed site copy and entities
  components/         layout, UI, capabilities, solutions, intake
  fonts/              self-hosted Manrope (latin + latin-ext, weights 400–700)
  styles/             fonts, tokens, base, layout, components, responsive
  lib/seo.ts          route metadata, canonical URLs, sitemap XML, OG image hook
  lib/intake.ts       ProjectBrief model, validation, submitBrief()
```

`App` owns project-intake open state and focus restoration. `SiteHeader` owns mega-menu and mobile navigation. Page copy lives in `src/content/`. Canonical origin is `site.url` (`https://superscience.tech`).

Route-level `React.lazy` was evaluated and not used: `renderToString` prerender must emit complete HTML for every public path.

## Tech stack

- React 19, TypeScript 6, Vite 8
- oxlint for linting
- React Router for public routing
- No state library, CSS framework, UI kit, analytics or tracking
- Website runtime dependencies: `react`, `react-dom`, `react-router`
- API (optional, `server/`): Express, `pg`, Zod. PostgreSQL via Docker Compose for local development.

## Local development

```bash
npm install
npm run dev        # website only, http://localhost:5173
```

Website + CRM API:

```bash
docker compose up -d postgres
npm install --prefix server
npm run db:migrate
# set AUTH_SESSION_SECRET in .env.local, then:
npm run staff:create -- --email you@example.com --password 'a-long-passphrase' --name 'Your Name'
npm run staff:assign-role -- --email you@example.com --role ADMIN
npm run dev:api      # http://127.0.0.1:3001
# in another terminal, with VITE_INTAKE_ENDPOINT set in .env.local:
npm run dev
```

## Build

```bash
npm run build      # tsc -b && sitemap && vite build && prerender → dist/
npm run preview    # serve dist/ locally
npm run lint       # oxlint
```

`npm run build` writes crawlable HTML for the public routes and `dist/404.html`. Generated `dist/` and `dist-ssr/` are not committed.

## Environment variables

Copy `.env.example` to `.env.local` (git-ignored).

| Variable | Purpose |
| --- | --- |
| `VITE_INTAKE_ENDPOINT` | Absolute URL of `POST /api/v1/project-inquiries`. When set, the form reports success only after a 2xx response. When empty, the form never claims receipt and instead opens a pre-filled `mailto:` draft to `hello@superscience.tech`. |
| `DATABASE_URL` | PostgreSQL URL for the API. |
| `API_PORT` / `API_HOST` | API listen address. Defaults: `3001` / `127.0.0.1`. |
| `CORS_ORIGIN` | Comma-separated allowed browser origins. `*` is refused in production. |
| `STAFF_ROUTES_ENABLED` | Staff CRM routes. Default `true` in development/test, `false` in production. When enabled, they require authentication. |
| `AUTH_SESSION_SECRET` | Required. ≥32 characters. HMAC key for staff session tokens. Never commit a real value. |
| `AUTH_SESSION_TTL_SECONDS` | Absolute staff session lifetime. Default `43200`. |
| `AUTH_COOKIE_NAME` | Default `sst_staff_session`. |
| `AUTH_COOKIE_SECURE` | Default true in production. Production requires true (HTTPS). |
| `AUTH_COOKIE_SAMESITE` | `Lax` (default), `Strict`, or `None`. |
| `ENABLE_HSTS` | API HSTS header. Default `false`. Enable only when HTTPS is guaranteed. |
| `TRUST_PROXY` | Trust one reverse proxy for client IP. Default `false`. |

See `.env.example`, [docs/crm/README.md](docs/crm/README.md), and [docs/security/security-baseline.md](docs/security/security-baseline.md). Client-side file checks remain a convenience, not a security boundary. Attachments are currently not transmitted or stored.

## Current features

- Responsive public site from 320px through 1920px
- Desktop navigation with Solutions and Capabilities mega-menu; mobile navigation with disclosure panels
- Project intake dialog built on native `<dialog>` (`showModal()`): focus containment, Escape and backdrop close, focus returned to the opening button, page scroll locked while open
- Intake validation with visible labels, `autocomplete` on name / organization / email, text error messages linked via `aria-describedby`, an error summary, attachment type/size check (PDF, Word, text, Markdown, PNG, JPEG; 10 MB; browser-only), and a hidden honeypot field
- Required consent checkbox explaining that submitted information is used to respond to the inquiry
- Skip link and `main` landmark; Escape and outside-click close for menus
- Route metadata, Organization JSON-LD, `robots.txt`, generated `sitemap.xml`, prerendered HTML
- Self-hosted Manrope; `site.webmanifest` using the existing favicon

## Current limitations

- Staff authentication and CRM RBAC are implemented; Client Portal authorization is not
- CRM staff routes require a session when enabled; they default off in production and must stay off the public internet. See [docs/security/staff-api.md](docs/security/staff-api.md) and [docs/security/authentication.md](docs/security/authentication.md)
- Password reset and MFA are not implemented
- No file storage: selected attachments are not transmitted
- Briefs go to email only when `VITE_INTAKE_ENDPOINT` is empty
- No privacy policy page yet; the consent copy is intentionally minimal and has a placeholder for a future link
- Client Portal is not implemented
- No `og:image` / social preview image yet. Set `OG_IMAGE_PATH` in `src/lib/seo.ts` when a real asset exists. Do not invent a URL.
- No dedicated Apple touch PNG; the SVG favicon is the current mark
- Production hosts must apply security headers themselves (see below). Vite `server`/`preview` headers do not become production policy.
- Website intake tests: `npm run test:web`. API tests (Postgres required): `npm run test:api`.

## Production hosting

This repository does not include a specific host config. When you deploy `dist/`, set at least:

| Header | Recommended value |
| --- | --- |
| `X-Content-Type-Options` | `nosniff` |
| `Referrer-Policy` | `strict-origin-when-cross-origin` |
| `X-Frame-Options` | `DENY` |
| `Permissions-Policy` | `camera=(), microphone=(), geolocation=(), payment=()` |
| `Content-Security-Policy` | Start from `default-src 'self'`. JSON-LD in `index.html` is an inline script and needs a hash or `'unsafe-inline'` for `script-src`. Styles are bundled; fonts are self-hosted. Do not add a CSP that blocks React, routing, or prerendered assets. |

Canonical domain is already `https://superscience.tech` via `site.url`. If that origin changes, update `src/content/site.ts` only.

The same non-CSP headers are applied to `npm run dev` and `npm run preview` in `vite.config.ts` for local checking.

## Future architecture (planned, not implemented)

- Intake endpoint or CRM integration behind `submitBrief()`
- Privacy policy page linked from the consent checkbox
- Final brand favicon, Apple touch icon, and OG image
- Automated tests and CI
=======
# Super-Science-and-Tech_Agency_web
# Super-Science-and-Tech_Agency_web
>>>>>>> origin/main
