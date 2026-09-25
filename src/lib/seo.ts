import { capabilities, capabilitySection } from '../content/capabilities.ts'
import { industrySection } from '../content/industries.ts'
import { productSection } from '../content/products.ts'
import { researchBand } from '../content/research.ts'
import { processSection } from '../content/process.ts'
import { contactSection, site, workSection } from '../content/site.ts'
import { solutionSection, solutions } from '../content/solutions.ts'

export type PageMetadata = {
  title: string
  description: string
  path: string
  robots?: 'index,follow' | 'noindex,follow'
}

const SITE_NAME = site.name
const ORIGIN = site.url

/**
 * Set this to a real public path (for example `/og.png`) when a brand social image exists.
 * Do not invent a URL. Missing image is valid; metadata simply omits og:image.
 */
export const OG_IMAGE_PATH: string | undefined = undefined

export function twitterCard(): 'summary' | 'summary_large_image' {
  return OG_IMAGE_PATH ? 'summary_large_image' : 'summary'
}

export function ogImageAbsoluteUrl(): string | undefined {
  return OG_IMAGE_PATH ? absoluteUrl(OG_IMAGE_PATH) : undefined
}

/** Existing homepage metadata from index.html — do not invent a new claim. */
export const HOME_TITLE = 'Super Science and Tech | Technology, AI & Engineering'
export const HOME_DESCRIPTION =
  'Super Science and Tech designs, engineers and evolves software, intelligent systems and emerging technology.'

export const NOT_FOUND_TITLE = `Page not found | ${SITE_NAME}`
export const NOT_FOUND_DESCRIPTION = 'This page was not found. Return to the homepage or another public section.'

export const STATIC_PATHS = [
  '/',
  '/solutions',
  '/capabilities',
  '/industries',
  '/work',
  '/research',
  '/products',
  '/technology',
  '/company',
  '/contact',
] as const

export type StaticPath = (typeof STATIC_PATHS)[number]

const STATIC_META: Record<StaticPath, Pick<PageMetadata, 'title' | 'description'>> = {
  '/': { title: HOME_TITLE, description: HOME_DESCRIPTION },
  '/solutions': {
    title: `Solutions | ${SITE_NAME}`,
    description: solutionSection.lede ?? solutionSection.title,
  },
  '/capabilities': {
    title: `Capabilities | ${SITE_NAME}`,
    description: capabilitySection.lede ?? capabilitySection.title,
  },
  '/industries': {
    title: `Industries | ${SITE_NAME}`,
    description: industrySection.lede ?? industrySection.title,
  },
  '/work': {
    title: `Work | ${SITE_NAME}`,
    description: workSection.lede,
  },
  '/research': {
    title: `Research | ${SITE_NAME}`,
    description: researchBand.body,
  },
  '/products': {
    title: `Products | ${SITE_NAME}`,
    description: productSection.lede ?? productSection.title,
  },
  '/technology': {
    title: `Technology | ${SITE_NAME}`,
    description: HOME_DESCRIPTION,
  },
  '/company': {
    title: `Company | ${SITE_NAME}`,
    description: processSection.lede ?? processSection.title,
  },
  '/contact': {
    title: `Contact | ${SITE_NAME}`,
    description: `${contactSection.title} ${contactSection.titleAccent}`,
  },
}

export function normalizePath(path: string): string {
  if (!path || path === '/') return '/'
  const trimmed = path.split('?')[0]?.split('#')[0] ?? path
  const withSlash = trimmed.startsWith('/') ? trimmed : `/${trimmed}`
  return withSlash.length > 1 ? withSlash.replace(/\/+$/, '') : '/'
}

export function absoluteUrl(path: string): string {
  const normalized = normalizePath(path)
  return normalized === '/' ? `${ORIGIN}/` : `${ORIGIN}${normalized}`
}

export function getSolutionBySlug(slug: string | undefined) {
  if (!slug) return undefined
  return solutions.find((item) => item.slug === slug)
}

export function getCapabilityBySlug(slug: string | undefined) {
  if (!slug) return undefined
  return capabilities.find((item) => item.slug === slug)
}

export function getPublicPaths(): string[] {
  return [
    ...STATIC_PATHS,
    ...solutions.map((item) => `/solutions/${item.slug}`),
    ...capabilities.map((item) => `/capabilities/${item.slug}`),
  ]
}

export function getNotFoundMetadata(path: string): PageMetadata {
  return {
    title: NOT_FOUND_TITLE,
    description: NOT_FOUND_DESCRIPTION,
    path: normalizePath(path),
    robots: 'noindex,follow',
  }
}

export function getMetadataForPath(path: string): PageMetadata {
  const normalized = normalizePath(path)
  const staticMeta = STATIC_META[normalized as StaticPath]
  if (staticMeta) return { ...staticMeta, path: normalized, robots: 'index,follow' }

  const solutionMatch = /^\/solutions\/([^/]+)$/.exec(normalized)
  if (solutionMatch) {
    const item = getSolutionBySlug(solutionMatch[1])
    if (!item) return getNotFoundMetadata(normalized)
    return {
      title: `${item.title} | Solutions | ${SITE_NAME}`,
      description: item.summary,
      path: normalized,
      robots: 'index,follow',
    }
  }

  const capabilityMatch = /^\/capabilities\/([^/]+)$/.exec(normalized)
  if (capabilityMatch) {
    const item = getCapabilityBySlug(capabilityMatch[1])
    if (!item) return getNotFoundMetadata(normalized)
    return {
      title: `${item.title} | Capabilities | ${SITE_NAME}`,
      description: item.summary,
      path: normalized,
      robots: 'index,follow',
    }
  }

  if (normalized === '/staff' || normalized.startsWith('/staff/')) {
    const title = normalized === '/staff/login' ? `Staff sign in | ${SITE_NAME}` : `Staff workspace | ${SITE_NAME}`
    return {
      title,
      description: 'Private staff workspace for Super Science and Tech operations.',
      path: normalized,
      robots: 'noindex,follow',
    }
  }

  if (normalized === '/portal' || normalized.startsWith('/portal/')) {
    const title =
      normalized === '/portal/login'
        ? `Client portal login | ${SITE_NAME}`
        : `Client portal | ${SITE_NAME}`
    return {
      title,
      description: 'Private client workspace for Super Science and Tech project information.',
      path: normalized,
      robots: 'noindex,follow',
    }
  }

  return getNotFoundMetadata(normalized)
}

function upsertMeta(selector: string, attributes: Record<string, string>) {
  if (typeof document === 'undefined') return
  let element = document.head.querySelector(selector)
  if (!element) {
    element = document.createElement('meta')
    document.head.appendChild(element)
  }
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value)
}

function upsertLink(rel: string, href: string) {
  if (typeof document === 'undefined') return
  let element = document.head.querySelector(`link[rel="${rel}"]`)
  if (!element) {
    element = document.createElement('link')
    element.setAttribute('rel', rel)
    document.head.appendChild(element)
  }
  element.setAttribute('href', href)
}

export function setPageMetadata(meta: PageMetadata) {
  if (typeof document === 'undefined') return
  const canonical = absoluteUrl(meta.path)
  const robots = meta.robots ?? 'index,follow'
  const image = ogImageAbsoluteUrl()
  document.title = meta.title
  upsertMeta('meta[name="description"]', { name: 'description', content: meta.description })
  upsertMeta('meta[name="robots"]', { name: 'robots', content: robots })
  upsertLink('canonical', canonical)
  upsertMeta('meta[property="og:title"]', { property: 'og:title', content: meta.title })
  upsertMeta('meta[property="og:description"]', { property: 'og:description', content: meta.description })
  upsertMeta('meta[property="og:url"]', { property: 'og:url', content: canonical })
  upsertMeta('meta[property="og:type"]', { property: 'og:type', content: 'website' })
  upsertMeta('meta[name="twitter:card"]', { name: 'twitter:card', content: twitterCard() })
  upsertMeta('meta[name="twitter:title"]', { name: 'twitter:title', content: meta.title })
  upsertMeta('meta[name="twitter:description"]', { name: 'twitter:description', content: meta.description })
  if (image) {
    upsertMeta('meta[property="og:image"]', { property: 'og:image', content: image })
    upsertMeta('meta[name="twitter:image"]', { name: 'twitter:image', content: image })
  }
}

export function sitemapXml(paths: string[] = getPublicPaths()): string {
  const urls = paths
    .map((path) => `  <url><loc>${escapeXml(absoluteUrl(path))}</loc></url>`)
    .join('\n')
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`
}

function escapeXml(value: string) {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}
