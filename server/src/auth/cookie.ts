import type { AppEnv } from '../config/env.ts'

export function parseCookies(header: string | undefined): Record<string, string> {
  if (!header) return {}
  const out: Record<string, string> = {}
  for (const part of header.split(';')) {
    const trimmed = part.trim()
    const eq = trimmed.indexOf('=')
    if (eq <= 0) continue
    const name = trimmed.slice(0, eq).trim()
    const value = trimmed.slice(eq + 1).trim()
    out[name] = decodeURIComponent(value)
  }
  return out
}

export function sessionCookieOptions(env: AppEnv) {
  return {
    name: env.AUTH_COOKIE_NAME,
    maxAgeSec: env.AUTH_SESSION_TTL_SECONDS,
    secure: env.AUTH_COOKIE_SECURE,
    sameSite: env.AUTH_COOKIE_SAMESITE,
  }
}

export function serializeSessionCookie(env: AppEnv, token: string) {
  const options = sessionCookieOptions(env)
  return buildCookie(options.name, token, {
    maxAge: options.maxAgeSec,
    secure: options.secure,
    sameSite: options.sameSite,
  })
}

export function clearSessionCookie(env: AppEnv) {
  const options = sessionCookieOptions(env)
  return buildCookie(options.name, '', {
    maxAge: 0,
    secure: options.secure,
    sameSite: options.sameSite,
  })
}

export function serializeClientSessionCookie(env: AppEnv, token: string) {
  return buildCookie(env.AUTH_CLIENT_COOKIE_NAME, token, {
    maxAge: env.AUTH_SESSION_TTL_SECONDS,
    secure: env.AUTH_COOKIE_SECURE,
    sameSite: env.AUTH_COOKIE_SAMESITE,
  })
}

export function serializeClientMfaCookie(env: AppEnv, token: string) {
  return buildCookie(env.AUTH_CLIENT_MFA_COOKIE_NAME, token, {
    maxAge: 300,
    secure: env.AUTH_COOKIE_SECURE,
    sameSite: env.AUTH_COOKIE_SAMESITE,
  })
}

export function clearClientMfaCookie(env: AppEnv) {
  return buildCookie(env.AUTH_CLIENT_MFA_COOKIE_NAME, '', {
    maxAge: 0,
    secure: env.AUTH_COOKIE_SECURE,
    sameSite: env.AUTH_COOKIE_SAMESITE,
  })
}

export function clearClientSessionCookie(env: AppEnv) {
  return buildCookie(env.AUTH_CLIENT_COOKIE_NAME, '', {
    maxAge: 0,
    secure: env.AUTH_COOKIE_SECURE,
    sameSite: env.AUTH_COOKIE_SAMESITE,
  })
}

function buildCookie(
  name: string,
  value: string,
  options: { maxAge: number; secure: boolean; sameSite: 'Lax' | 'Strict' | 'None' },
) {
  const parts = [
    `${name}=${encodeURIComponent(value)}`,
    'Path=/',
    'HttpOnly',
    `SameSite=${options.sameSite}`,
    `Max-Age=${options.maxAge}`,
  ]
  if (options.secure) parts.push('Secure')
  return parts.join('; ')
}

export function readSessionToken(cookieHeader: string | undefined, name: string) {
  return parseCookies(cookieHeader)[name]
}
