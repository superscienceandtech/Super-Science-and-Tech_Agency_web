import { hashSessionToken } from '../auth/sessionToken.ts'

export function hashClientSessionToken(token: string, secret: string) {
  return hashSessionToken(`client:${token}`, secret)
}
