import { createHash, createHmac } from 'node:crypto'
import { Readable } from 'node:stream'
import { assertSafeStorageKey } from './keys.ts'
import { StorageError, type PutObjectInput, type StorageProvider, type StoredObject } from './types.ts'

export type S3Config = {
  bucket: string
  region: string
  endpoint: string
  accessKeyId: string
  secretAccessKey: string
  fetchFn?: typeof fetch
}

function hmac(key: Buffer | string, data: string) {
  return createHmac('sha256', key).update(data).digest()
}

function sha256(body: Buffer | string) {
  return createHash('sha256').update(body).digest('hex')
}

function amzDate(now: Date) {
  const iso = now.toISOString().replace(/[:-]|\.\d{3}/g, '')
  return { amz: iso, date: iso.slice(0, 8) }
}

function encodeKey(key: string) {
  return key
    .split('/')
    .map((part) => encodeURIComponent(part))
    .join('/')
}

export class S3StorageProvider implements StorageProvider {
  private readonly config: S3Config

  constructor(config: S3Config) {
    if (!config.endpoint.startsWith('https://')) {
      throw new StorageError('STORAGE_FAILURE', 'Object storage requires TLS.')
    }
    this.config = config
  }

  private async signed(method: string, key: string | undefined, body: Buffer, query = '', contentType?: string) {
    const now = new Date()
    const { amz, date } = amzDate(now)
    const endpoint = new URL(this.config.endpoint)
    const canonicalUri = `/${this.config.bucket}${key ? `/${encodeKey(key)}` : ''}`
    const payloadHash = sha256(body)
    const headers: Record<string, string> = {
      host: endpoint.host,
      'x-amz-content-sha256': payloadHash,
      'x-amz-date': amz,
    }
    if (contentType) headers['content-type'] = contentType
    const signedHeaderNames = Object.keys(headers).sort()
    const canonicalHeaders = signedHeaderNames.map((name) => `${name}:${headers[name]}\n`).join('')
    const signedHeaders = signedHeaderNames.join(';')
    const canonical = [method, canonicalUri, query, canonicalHeaders, signedHeaders, payloadHash].join('\n')
    const scope = `${date}/${this.config.region}/s3/aws4_request`
    const stringToSign = ['AWS4-HMAC-SHA256', amz, scope, sha256(canonical)].join('\n')
    const signingKey = hmac(hmac(hmac(hmac(`AWS4${this.config.secretAccessKey}`, date), this.config.region), 's3'), 'aws4_request')
    const signature = createHmac('sha256', signingKey).update(stringToSign).digest('hex')
    headers.authorization = `AWS4-HMAC-SHA256 Credential=${this.config.accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`
    const url = `${endpoint.origin}${canonicalUri}${query ? `?${query}` : ''}`
    const response = await (this.config.fetchFn ?? fetch)(url, {
      method,
      headers,
      body: method === 'GET' || method === 'HEAD' || method === 'DELETE' ? undefined : body,
    })
    return response
  }

  async putObject(input: PutObjectInput) {
    const key = assertSafeStorageKey(input.key)
    const response = await this.signed('PUT', key, input.body, '', input.contentType)
    if (!response.ok) throw new StorageError('STORAGE_FAILURE', 'Object storage rejected the upload.')
    return { contentType: input.contentType, contentLength: input.body.length }
  }

  async headObject(key: string) {
    const safe = assertSafeStorageKey(key)
    const response = await this.signed('HEAD', safe, Buffer.alloc(0))
    if (response.status === 404) return undefined
    if (!response.ok) throw new StorageError('STORAGE_FAILURE', 'Object storage could not be read.')
    const length = Number(response.headers.get('content-length') ?? '0')
    return {
      contentType: response.headers.get('content-type') ?? 'application/octet-stream',
      contentLength: length,
    }
  }

  async getObject(key: string): Promise<StoredObject | undefined> {
    const safe = assertSafeStorageKey(key)
    const response = await this.signed('GET', safe, Buffer.alloc(0))
    if (response.status === 404) return undefined
    if (!response.ok || !response.body) throw new StorageError('STORAGE_FAILURE', 'Object storage could not be read.')
    const length = Number(response.headers.get('content-length') ?? '0')
    return {
      contentType: response.headers.get('content-type') ?? 'application/octet-stream',
      contentLength: length,
      body: Readable.fromWeb(response.body as import('node:stream/web').ReadableStream),
    }
  }

  async deleteObject(key: string) {
    const safe = assertSafeStorageKey(key)
    const response = await this.signed('DELETE', safe, Buffer.alloc(0))
    if (!response.ok && response.status !== 404) {
      throw new StorageError('STORAGE_FAILURE', 'Object storage could not delete the object.')
    }
  }

  async listKeys() {
    const query = 'list-type=2'
    const response = await this.signed('GET', undefined, Buffer.alloc(0), query)
    if (!response.ok) throw new StorageError('STORAGE_FAILURE', 'Object storage could not be listed.')
    const xml = await response.text()
    return [...xml.matchAll(/<Key>([^<]+)<\/Key>/g)].map((match) => decodeURIComponent(match[1]))
  }
}
