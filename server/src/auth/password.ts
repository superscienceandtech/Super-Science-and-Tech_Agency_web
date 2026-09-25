import { Algorithm, hash, verify } from '@node-rs/argon2'

/** OWASP-style Argon2id defaults. Tests use a cheaper profile via env. */
export const ARGON2_MEMORY_KIB = 19_456
export const ARGON2_TIME_COST = 2
export const ARGON2_PARALLELISM = 1
export const PASSWORD_MIN_LENGTH = 12
export const PASSWORD_MAX_LENGTH = 128

export function argon2Options(env: string) {
  const test = env === 'test'
  return {
    algorithm: Algorithm.Argon2id,
    memoryCost: test ? 4_096 : ARGON2_MEMORY_KIB,
    timeCost: test ? 1 : ARGON2_TIME_COST,
    parallelism: ARGON2_PARALLELISM,
  }
}

export function assertPasswordPolicy(password: string) {
  if (password.length < PASSWORD_MIN_LENGTH) {
    return `Password must be at least ${PASSWORD_MIN_LENGTH} characters.`
  }
  if (password.length > PASSWORD_MAX_LENGTH) {
    return `Password must be at most ${PASSWORD_MAX_LENGTH} characters.`
  }
  return undefined
}

export async function hashPassword(password: string, env: string) {
  return hash(password, argon2Options(env))
}

export async function verifyPassword(passwordHash: string, password: string, env: string) {
  return verify(passwordHash, password, argon2Options(env))
}

let dummyHashPromise: Promise<string> | undefined

export function dummyPasswordHash(env: string) {
  dummyHashPromise ??= hashPassword('not-a-real-password-used-only-for-timing', env)
  return dummyHashPromise
}
