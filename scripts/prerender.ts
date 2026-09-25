import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { build } from 'vite'

type ServerEntry = {
  render: (url: string) => string
  getPublicPaths: () => string[]
  getMetadataForPath: (path: string) => {
    title: string
    description: string
    path: string
    robots?: string
  }
  absoluteUrl: (path: string) => string
  sitemapXml: (paths?: string[]) => string
  twitterCard: () => string
}

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const dist = resolve(root, 'dist')
const ssrOut = resolve(root, 'dist-ssr')

await build({
  root,
  build: {
    ssr: resolve(root, 'src/entry-server.tsx'),
    outDir: ssrOut,
    emptyOutDir: true,
  },
})

const entry = await import(pathToFileURL(resolve(ssrOut, 'entry-server.js')).href) as ServerEntry
const template = readFileSync(resolve(dist, 'index.html'), 'utf8')
const paths = [...entry.getPublicPaths(), '/404']

function escapeAttr(value: string) {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;')
}

function applyMetadata(html: string, path: string) {
  const meta = path === '/404' ? entry.getMetadataForPath('/not-found') : entry.getMetadataForPath(path)
  const canonical = entry.absoluteUrl(meta.path)
  const robots = meta.robots ?? 'index,follow'
  return html
    .replace(/<title>[^<]*<\/title>/, `<title>${escapeAttr(meta.title)}</title>`)
    .replace(
      /<meta name="description" content="[^"]*" \/>/,
      `<meta name="description" content="${escapeAttr(meta.description)}" />`,
    )
    .replace(/<link rel="canonical" href="[^"]*" \/>/, `<link rel="canonical" href="${canonical}" />`)
    .replace(/<meta property="og:title" content="[^"]*" \/>/, `<meta property="og:title" content="${escapeAttr(meta.title)}" />`)
    .replace(
      /<meta property="og:description" content="[^"]*" \/>/,
      `<meta property="og:description" content="${escapeAttr(meta.description)}" />`,
    )
    .replace(/<meta property="og:url" content="[^"]*" \/>/, `<meta property="og:url" content="${canonical}" />`)
    .replace(
      /<meta name="twitter:card" content="[^"]*" \/>/,
      `<meta name="twitter:card" content="${entry.twitterCard()}" />`,
    )
    .replace(/<meta name="twitter:title" content="[^"]*" \/>/, `<meta name="twitter:title" content="${escapeAttr(meta.title)}" />`)
    .replace(
      /<meta name="twitter:description" content="[^"]*" \/>/,
      `<meta name="twitter:description" content="${escapeAttr(meta.description)}" />`,
    )
    .replace(/<meta name="robots" content="[^"]*" \/>/, `<meta name="robots" content="${robots}" />`)
}

function fileFor(path: string) {
  if (path === '/') return resolve(dist, 'index.html')
  if (path === '/404') return resolve(dist, '404.html')
  return resolve(dist, path.slice(1), 'index.html')
}

for (const path of paths) {
  const appHtml = entry.render(path === '/404' ? '/__not-found__' : path)
  const html = applyMetadata(template, path).replace('<div id="root"></div>', `<div id="root">${appHtml}</div>`)
  const file = fileFor(path)
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, html)
  console.log(`prerender ${path} → ${file}`)
}

writeFileSync(resolve(dist, 'sitemap.xml'), entry.sitemapXml())
console.log(`prerendered ${paths.length} documents`)
