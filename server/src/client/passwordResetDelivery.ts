import { appendFile, mkdir } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import type { AppEnv } from '../config/env.ts'

export type PasswordResetDelivery = {
  deliver(input: { email: string; token: string }): Promise<void>
}

const captured: { email: string; token: string }[] = []

export function takeCapturedPasswordResets() {
  return captured.splice(0, captured.length)
}

export function capturingPasswordResetDelivery(): PasswordResetDelivery {
  return {
    async deliver(input) {
      captured.push({ email: input.email, token: input.token })
    },
  }
}

export function unavailablePasswordResetDelivery(): PasswordResetDelivery {
  return {
    async deliver() {
      // Production without an email provider accepts the request and stores only the token hash.
      // The plaintext token is not logged.
    },
  }
}

export function devFilePasswordResetDelivery(): PasswordResetDelivery {
  const file = resolve(process.cwd(), '.local', 'password-reset-outbox.jsonl')
  return {
    async deliver(input) {
      await mkdir(dirname(file), { recursive: true })
      await appendFile(file, `${JSON.stringify({ email: input.email, token: input.token, at: new Date().toISOString() })}\n`)
    },
  }
}

export function createPasswordResetDelivery(env: AppEnv): PasswordResetDelivery {
  if (env.NODE_ENV === 'test') return capturingPasswordResetDelivery()
  if (env.NODE_ENV === 'production') return unavailablePasswordResetDelivery()
  return devFilePasswordResetDelivery()
}
