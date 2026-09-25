import type { AppEnv } from '../config/env.ts'
import { LocalDirectoryStorageProvider } from './localProvider.ts'
import { MemoryStorageProvider } from './memoryProvider.ts'
import { S3StorageProvider } from './s3Provider.ts'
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

  if (env.STORAGE_PROVIDER === 's3') {
    if (!env.STORAGE_BUCKET || !env.STORAGE_REGION || !env.STORAGE_ACCESS_KEY || !env.STORAGE_SECRET_KEY) {
      throw new Error(
        'Invalid storage configuration. Production private object storage requires STORAGE_BUCKET, STORAGE_REGION, STORAGE_ACCESS_KEY, and STORAGE_SECRET_KEY.',
      )
    }
    const endpoint = env.STORAGE_ENDPOINT || `https://s3.${env.STORAGE_REGION}.amazonaws.com`
    return new S3StorageProvider({
      bucket: env.STORAGE_BUCKET,
      region: env.STORAGE_REGION,
      endpoint,
      accessKeyId: env.STORAGE_ACCESS_KEY,
      secretAccessKey: env.STORAGE_SECRET_KEY,
    })
  }

  throw new Error(`Invalid storage configuration. Unknown STORAGE_PROVIDER: ${env.STORAGE_PROVIDER}`)
}
