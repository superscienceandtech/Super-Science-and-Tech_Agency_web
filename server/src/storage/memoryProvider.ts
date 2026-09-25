import { Readable } from 'node:stream'
import { assertSafeStorageKey } from './keys.ts'
import { StorageError, type PutObjectInput, type StorageObjectMeta, type StorageProvider, type StoredObject } from './types.ts'

type Recorded = { body: Buffer; contentType: string }

export class MemoryStorageProvider implements StorageProvider {
  private readonly objects = new Map<string, Recorded>()
  failNext = false

  private guard() {
    if (this.failNext) {
      this.failNext = false
      throw new StorageError('STORAGE_FAILURE', 'Storage is unavailable.')
    }
  }

  async putObject(input: PutObjectInput): Promise<StorageObjectMeta> {
    this.guard()
    const key = assertSafeStorageKey(input.key)
    this.objects.set(key, { body: Buffer.from(input.body), contentType: input.contentType })
    return { contentType: input.contentType, contentLength: input.body.length }
  }

  async headObject(key: string): Promise<StorageObjectMeta | undefined> {
    this.guard()
    const recorded = this.objects.get(assertSafeStorageKey(key))
    if (!recorded) return undefined
    return { contentType: recorded.contentType, contentLength: recorded.body.length }
  }

  async getObject(key: string): Promise<StoredObject | undefined> {
    this.guard()
    const recorded = this.objects.get(assertSafeStorageKey(key))
    if (!recorded) return undefined
    return {
      contentType: recorded.contentType,
      contentLength: recorded.body.length,
      body: Readable.from(recorded.body),
    }
  }

  async deleteObject(key: string): Promise<void> {
    this.guard()
    this.objects.delete(assertSafeStorageKey(key))
  }

  async listKeys(): Promise<string[]> {
    this.guard()
    return [...this.objects.keys()]
  }
}
