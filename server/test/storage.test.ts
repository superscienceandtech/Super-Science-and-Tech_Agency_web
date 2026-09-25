import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { loadConfig } from '../src/config/env.ts'
import { createStorageProvider } from '../src/storage/factory.ts'
import { validateStoredFile } from '../src/storage/content.ts'
import { contentDispositionAttachment, sanitizeDownloadFilename } from '../src/storage/filenames.ts'
import { assertSafeStorageKey, createStorageKey } from '../src/storage/keys.ts'
import { assertPrivateStorageRoot, LocalDirectoryStorageProvider } from '../src/storage/localProvider.ts'
import { MemoryStorageProvider } from '../src/storage/memoryProvider.ts'
import { StorageError } from '../src/storage/types.ts'
import { TEST_SESSION_SECRET, testDatabaseUrl } from './helpers.ts'

const orgId = '11111111-1111-4111-8111-111111111111'
const docId = '22222222-2222-4222-8222-222222222222'

function pdfBytes() {
  return Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n')
}

async function roundTrip(provider: MemoryStorageProvider | LocalDirectoryStorageProvider) {
  const key = createStorageKey(orgId, docId)
  const body = pdfBytes()
  await provider.putObject({ key, body, contentType: 'application/pdf' })
  const head = await provider.headObject(key)
  assert.equal(head?.contentLength, body.length)
  const got = await provider.getObject(key)
  assert.ok(got)
  const chunks: Buffer[] = []
  for await (const chunk of got.body) chunks.push(Buffer.from(chunk))
  assert.deepEqual(Buffer.concat(chunks), body)
  await provider.deleteObject(key)
  assert.equal(await provider.headObject(key), undefined)
  assert.equal(await provider.getObject(key), undefined)
}

test('memory storage put, head, get, delete, and missing objects', async () => {
  await roundTrip(new MemoryStorageProvider())
})

test('local storage put, head, get, delete, and missing objects', async () => {
  const root = await mkdtemp(join(tmpdir(), 'sst-storage-'))
  try {
    await roundTrip(new LocalDirectoryStorageProvider(root))
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('storage failures and path traversal are rejected', async () => {
  const memory = new MemoryStorageProvider()
  memory.failNext = true
  await assert.rejects(() => memory.putObject({ key: createStorageKey(orgId, docId), body: pdfBytes(), contentType: 'application/pdf' }), StorageError)
  assert.throws(() => assertSafeStorageKey('../../etc/passwd'), StorageError)
  assert.throws(() => assertSafeStorageKey('C:\\Windows\\system32'), StorageError)
  assert.throws(() => assertSafeStorageKey('/absolute/path'), StorageError)
  assert.throws(() => assertSafeStorageKey('organizations/not-a-uuid/documents/x/y'), StorageError)
  const key = createStorageKey(orgId, docId)
  assert.equal(assertSafeStorageKey(key), key)
  assert.throws(() => assertPrivateStorageRoot(join(process.cwd(), 'public', 'uploads')), /public web directory/)
  assert.throws(() => assertPrivateStorageRoot(join(process.cwd(), 'dist', 'files')), /public web directory/)
})

test('filenames, MIME allowlist, and size limits are enforced', () => {
  assert.equal(sanitizeDownloadFilename('../../etc/passwd.pdf'), 'passwd.pdf')
  assert.equal(sanitizeDownloadFilename('brief.pdf\r\nX-Injected: yes'), 'brief.pdfX-Injected yes')
  assert.match(contentDispositionAttachment('Q2 brief.pdf'), /attachment; filename="/)
  assert.doesNotMatch(contentDispositionAttachment('brief.pdf\r\nSet-Cookie: a=b'), /\r|\n/)
  const pdf = validateStoredFile({ filename: 'brief.pdf', body: pdfBytes(), declaredMimeType: 'application/pdf', maxBytes: 1024 })
  assert.equal(pdf.mimeType, 'application/pdf')
  assert.throws(
    () =>
      validateStoredFile({
        filename: 'page.html',
        body: Buffer.from('<html><script>alert(1)</script></html>'),
        declaredMimeType: 'text/html',
        maxBytes: 1024,
      }),
    /not allowed/,
  )
  assert.throws(
    () =>
      validateStoredFile({
        filename: 'app.js',
        body: Buffer.from('console.log(1)'),
        declaredMimeType: 'application/javascript',
        maxBytes: 1024,
      }),
    /not allowed/,
  )
  assert.throws(
    () =>
      validateStoredFile({
        filename: 'icon.svg',
        body: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>'),
        declaredMimeType: 'image/svg+xml',
        maxBytes: 1024,
      }),
    /not allowed/,
  )
  assert.throws(
    () => validateStoredFile({ filename: 'huge.pdf', body: Buffer.alloc(21, 0x41), maxBytes: 20 }),
    /maximum allowed size/,
  )
})

test('production refuses memory and undocumented local storage', () => {
  const production = loadConfig({
    NODE_ENV: 'production',
    DATABASE_URL: testDatabaseUrl,
    CORS_ORIGIN: 'https://superscience.tech',
    API_HOST: '127.0.0.1',
    AUTH_SESSION_SECRET: TEST_SESSION_SECRET,
    STAFF_ROUTES_ENABLED: 'false',
    STORAGE_PROVIDER: 'memory',
  })
  assert.throws(() => createStorageProvider(production), /memory is not allowed/)
  const local = loadConfig({
    NODE_ENV: 'production',
    DATABASE_URL: testDatabaseUrl,
    CORS_ORIGIN: 'https://superscience.tech',
    API_HOST: '127.0.0.1',
    AUTH_SESSION_SECRET: TEST_SESSION_SECRET,
    STAFF_ROUTES_ENABLED: 'false',
    STORAGE_PROVIDER: 'local',
  })
  assert.throws(() => createStorageProvider(local), /not production object storage/)
})
