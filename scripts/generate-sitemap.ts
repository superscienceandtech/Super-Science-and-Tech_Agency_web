import { writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { sitemapXml } from '../src/lib/seo.ts'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const xml = sitemapXml()
writeFileSync(resolve(root, 'public/sitemap.xml'), xml)
console.log(`Wrote public/sitemap.xml (${xml.split('<url>').length - 1} URLs)`)
