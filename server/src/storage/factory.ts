import type { AppEnv } from '../config/env.ts'
import { LocalDirectoryStorageProvider } from './localProvider.ts'
import { MemoryStorageProvider } from './memoryProvider.ts'
import type { StorageProvider } from './types.ts'

export function createStorageProvider(env: AppEnv): StorageProvider {
  if (env.STORAGE_PROVIDER === 'memory') {
    if (env.NODE_ENV === 'production') {
      throw new Error('Invalid storage configuration. STORAGE_PROVIDER=memory is not allowed in production.')
    }
    return new MemoryStorageProvider()
  }

  if (env.STORAGE_PROVIDER === 'local') {
    if (env.NODE_ENV === 'production' && !env.STORAGE_ALLOW_LOCAL) {
      throw new Error(
        'Invalid storage configuration. Local filesystem storage is not production object storage. Set STORAGE_ALLOW_LOCAL=true only for explicit emergency use, or wire a private object-store adapter.',
      )
    }
    return new LocalDirectoryStorageProvider(env.STORAGE_LOCAL_DIR)
  }

  throw new Error(`Invalid storage configuration. Unknown STORAGE_PROVIDER: ${env.STORAGE_PROVIDER}`)
}
