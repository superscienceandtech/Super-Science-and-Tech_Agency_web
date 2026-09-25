import type { Readable } from 'node:stream'

export type StorageObjectMeta = {
  contentType: string
  contentLength: number
}

export type StoredObject = StorageObjectMeta & {
  body: Readable
}

export type PutObjectInput = {
  key: string
  body: Buffer
  contentType: string
}

export interface StorageProvider {
  putObject(input: PutObjectInput): Promise<StorageObjectMeta>
  headObject(key: string): Promise<StorageObjectMeta | undefined>
  getObject(key: string): Promise<StoredObject | undefined>
  deleteObject(key: string): Promise<void>
  listKeys(): Promise<string[]>
}

export class StorageError extends Error {
  readonly code: 'STORAGE_FAILURE' | 'INVALID_KEY'

  constructor(code: 'STORAGE_FAILURE' | 'INVALID_KEY', message: string) {
    super(message)
    this.code = code
  }
}
