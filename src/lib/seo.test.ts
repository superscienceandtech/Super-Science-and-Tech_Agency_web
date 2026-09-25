import assert from 'node:assert/strict'
import { test } from 'node:test'
import { getMetadataForPath, getPublicPaths, sitemapXml } from './seo.ts'

test('portal paths are noindex and stay out of the public sitemap', () => {
  const login = getMetadataForPath('/portal/login')
  const dashboard = getMetadataForPath('/portal')
  assert.equal(login.robots, 'noindex,follow')
  assert.equal(dashboard.robots, 'noindex,follow')
  const paths = getPublicPaths()
  assert.equal(paths.some((path) => path.startsWith('/portal')), false)
  assert.equal(sitemapXml().includes('/portal'), false)
  const staff = getMetadataForPath('/staff')
  assert.equal(staff.robots, 'noindex,follow')
  assert.equal(paths.some((path) => path.startsWith('/staff')), false)
  assert.equal(sitemapXml().includes('/staff'), false)
  assert.ok(paths.includes('/'))
  assert.ok(paths.includes('/contact'))
})
