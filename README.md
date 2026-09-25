# Super Science and Tech — website

Public website for Super Science and Tech and its Technology & Engineering Agency. The site presents solutions, the capability system, industries, work, research, products, technology and company information, and collects project briefs through an intake form.

The content policy is evidence-first: no invented clients, testimonials, metrics, products or research results. Placeholder sections say so explicitly.

## Project status

- Phase 1: React + TypeScript + Vite foundation, responsive homepage, project intake modal, mobile navigation, accessibility foundation.
- Phase 2: Full information architecture (Solutions, Capabilities, Industries, Work, Research, Products, Technology, Company), mega-menu, capability explorer with delivery-mode labels, expanded intake form, SEO metadata, Organization JSON-LD, `robots.txt`, `sitemap.xml`.
- Phase 3 / P0: git safety, honest intake submission, consent, file-upload checks, native `<dialog>`, menu and navigation accessibility, semantics, skip link, contrast fixes, template cleanup.
- P1: typed content modules, component architecture, tokenized CSS layers.
- P2 (current): React Router public routes, content-driven detail pages, breadcrumbs, route metadata, sitemap generation, prerendered HTML. No backend, CRM or Client Portal.

**Backend / CRM is not connected yet.** The intake form does not send data to a server unless `VITE_INTAKE_ENDPOINT` is configured (see below).

**Client Portal is not implemented yet.** The "Client login" control is a placeholder and only shows a notice.

## Architecture

Routed React application. Primary navigation uses real paths; hash anchors remain only for same-page targets such as `#main` and `#top`.

```
index.html            document shell, default SEO meta, Organization JSON-LD, font links
public/               favicon.svg, robots.txt, generated sitemap.xml
scripts/              generate-sitemap.ts, prerender.ts
src/
  main.tsx            React root + BrowserRouter
  entry-server.tsx    StaticRouter render for prerender
  routes.tsx          public route table
  App.tsx             shell, intake provider, header/footer/modal
  pages/              Home, Solutions, Capabilities, Industries, Work,
                      Research, Products, Technology, Company, Contact, NotFound
  content/            typed site copy and entities
  components/         layout, UI, capabilities, solutions, intake
  styles/             tokens, base, layout, components, responsive layers
  lib/seo.ts          route metadata, canonical URLs, sitemap XML
  lib/intake.ts       ProjectBrief model, validation, submitBrief()
```

`App` owns project-intake open state and focus restoration. `SiteHeader` owns mega-menu and mobile navigation. Page copy lives in `src/content/`. Canonical origin is `site.url` (`https://superscience.tech`).

## Tech stack

- React 19, TypeScript 6, Vite 8
- oxlint for linting
- React Router for public routing
- No state library, CSS framework or UI kit
- Runtime dependencies: `react`, `react-dom`, `react-router`

## Local development

```bash
npm install
npm run dev        # http://localhost:5173
```

## Build

```bash
npm run build      # tsc -b && vite build  → dist/
npm run preview    # serve dist/ locally
npm run lint       # oxlint
```

## Environment variables

Copy `.env.example` to `.env.local` (git-ignored).

| Variable | Purpose |
| --- | --- |
| `VITE_INTAKE_ENDPOINT` | Absolute URL that accepts a `POST` with `multipart/form-data` (fields of `ProjectBrief` plus `attachment` and `source`). When set, the form reports success only after a 2xx response. When empty, the form never claims receipt and instead opens a pre-filled `mailto:` draft to `hello@superscience.tech`. |

No endpoint exists yet in this repository. Any future endpoint must re-validate every field, the attachment type and size, and apply its own rate limiting and spam controls; client-side checks are a convenience, not a security boundary.

## Current features

- Responsive homepage with hero, statement band, solutions grid, capability explorer (Commercial / Engineering / Research / Experimental delivery modes), work placeholder, engineering process, research bands, industries, products placeholder, technology strip, contact band and footer
- Desktop navigation with Solutions and Capabilities mega-menu; mobile navigation with disclosure panels
- Project intake dialog built on native `<dialog>` (`showModal()`): focus containment, Escape and backdrop close, focus returned to the opening button, page scroll locked while open
- Intake validation with visible labels, `autocomplete` on name / organization / email, text error messages linked via `aria-describedby`, an error summary, and an attachment type/size check (PDF, Word, text, Markdown, PNG, JPEG; 10 MB)
- Required consent checkbox explaining that submitted information is used to respond to the inquiry
- Skip link and `main` landmark; Escape and outside-click close for menus; scrollable mobile navigation on short screens
- SEO metadata, Organization JSON-LD, `robots.txt`, `sitemap.xml`

## Current limitations

- No backend or CRM: briefs are sent only via the visitor's own email client unless an endpoint is configured
- No privacy policy page yet; the consent copy is intentionally minimal and has a placeholder for a future link
- Client Portal is not implemented
- Single URL: sections are not individually routable or indexable
- Client-rendered only: no pre-rendered HTML
- No `og:image` / social preview image and no final brand favicon
- Google Fonts is loaded from a third party (render-blocking, privacy consideration)
- No automated tests
- `App.tsx` and `App.css` are single files; component decomposition is planned

## Future architecture (planned, not implemented)

- Routing with per-section pages, per-route SEO and build-time pre-rendering
- Content moved to typed data modules (`src/content/*`) with slugs and cross-references
- Component decomposition (`src/components/*`, `src/pages/*`) and per-component CSS
- Intake endpoint or CRM integration behind `submitBrief()`
- Privacy policy page linked from the consent checkbox
- Self-hosted fonts, expanded design tokens, `jsx-a11y` lint rules, CI

See the Phase 3 audit for the full prioritised list.
