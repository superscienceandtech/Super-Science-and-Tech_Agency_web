import { createReadStream } from 'node:fs'
import { mkdir, readdir, rm, stat, writeFile } from 'node:fs/promises'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { assertSafeStorageKey } from './keys.ts'
import { StorageError, type PutObjectInput, type StorageObjectMeta, type StorageProvider, type StoredObject } from './types.ts'

const FORBIDDEN_SEGMENTS = new Set(['public', 'dist', 'dist-ssr', 'static'])

export function assertPrivateStorageRoot(root: string) {
  const resolved = resolve(root)
  const segments = resolved.split(/[/\\]/).map((part) => part.toLowerCase())
  if (segments.some((part) => FORBIDDEN_SEGMENTS.has(part))) {
    throw new StorageError('INVALID_KEY', 'Storage root must not be a public web directory.')
  }
  return resolved
}

function resolveObjectPath(root: string, key: string) {
  const safeKey = assertSafeStorageKey(key)
  const full = resolve(root, ...safeKey.split('/'))
  const rel = relative(root, full)
  if (!rel || rel.startsWith('..') || rel.split(sep).includes('..')) {
    throw new StorageError('INVALID_KEY', 'The storage key is not allowed.')
  }
  return full
}

export class LocalDirectoryStorageProvider implements StorageProvider {
  readonly root: string

  constructor(root: string) {
    this.root = assertPrivateStorageRoot(root)
  }

  async putObject(input: PutObjectInput): Promise<StorageObjectMeta> {
    const path = resolveObjectPath(this.root, input.key)
    await mkdir(dirname(path), { recursive: true })
    await writeFile(path, input.body)
    return { contentType: input.contentType, contentLength: input.body.length }
  }

  async headObject(key: string): Promise<StorageObjectMeta | undefined> {
    const path = resolveObjectPath(this.root, key)
    try {
      const info = await stat(path)
      if (!info.isFile()) return undefined
      return { contentType: 'application/octet-stream', contentLength: info.size }
    } catch {
      return undefined
    }
  }

  async getObject(key: string): Promise<StoredObject | undefined> {
    const meta = await this.headObject(key)
    if (!meta) return undefined
    return {
      ...meta,
      body: createReadStream(resolveObjectPath(this.root, key)),
    }
  }

  async deleteObject(key: string): Promise<void> {
    const path = resolveObjectPath(this.root, key)
    await rm(path, { force: true })
  }

  async listKeys(): Promise<string[]> {
    return collectKeys(this.root, this.root)
  }
}

async function collectKeys(root: string, current: string): Promise<string[]> {
  let entries
  try {
    entries = await readdir(current, { withFileTypes: true })
  } catch {
    return []
  }
  const keys: string[] = []
  for (const entry of entries) {
    const next = join(current, entry.name)
    if (entry.isDirectory()) {
      keys.push(...(await collectKeys(root, next)))
      continue
    }
    const rel = relative(root, next).split(sep).join('/')
    keys.push(rel)
  }
  return keys
}
