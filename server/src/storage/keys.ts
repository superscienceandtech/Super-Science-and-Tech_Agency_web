import { randomUUID } from 'node:crypto'
import { StorageError } from './types.ts'

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const STORAGE_KEY =
  /^organizations\/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\/documents\/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export function assertSafeStorageKey(key: string): string {
  if (
    !key ||
    key.includes('..') ||
    key.includes('\\') ||
    key.startsWith('/') ||
    /[A-Za-z]:/.test(key) ||
    key.includes('\0') ||
    key.includes('\r') ||
    key.includes('\n') ||
    !STORAGE_KEY.test(key)
  ) {
    throw new StorageError('INVALID_KEY', 'The storage key is not allowed.')
  }
  return key
}

export function createStorageKey(organizationId: string, documentId: string): string {
  if (!UUID.test(organizationId) || !UUID.test(documentId)) {
    throw new StorageError('INVALID_KEY', 'The storage key is not allowed.')
  }
  return assertSafeStorageKey(`organizations/${organizationId}/documents/${documentId}/${randomUUID()}`)
}
