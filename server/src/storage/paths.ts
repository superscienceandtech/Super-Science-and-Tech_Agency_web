import { resolve } from 'node:path'

const repoRoot = resolve(import.meta.dirname, '../../..')

export function defaultStorageLocalDir() {
  return resolve(repoRoot, '.local', 'document-storage')
}