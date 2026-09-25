import { createHmac, randomBytes } from 'node:crypto'

const TOKEN_BYTES = 32

export function createSessionToken() {
  return randomBytes(TOKEN_BYTES).toString('base64url')
}

export function hashSessionToken(token: string, secret: string) {
  return createHmac('sha256', secret).update(token).digest('hex')
}

export function sessionTokenLooksValid(token: string | undefined): token is string {
  return typeof token === 'string' && /^[A-Za-z0-9_-]{32,128}$/.test(token)
}
