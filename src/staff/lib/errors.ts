import type { ApiErrorBody } from '../types.ts'

export class StaffApiError extends Error {
  readonly status: number
  readonly code: string

  constructor(status: number, code: string, message: string) {
    super(message)
    this.status = status
    this.code = code
  }
}

export function messageForStatus(status: number, _code = '', fallback?: string): string {
  if (status === 401) return 'Your session has expired. Sign in again.'
  if (status === 403) return 'You do not have permission to do that.'
  if (status === 404) return 'That item is not available.'
  if (status === 409) return fallback && safeMessage(fallback) ? fallback : 'That change is not allowed.'
  if (status === 429) return 'Too many requests. Wait a moment and try again.'
  if (status >= 500) return 'The service is temporarily unavailable. Try again shortly.'
  if (fallback && safeMessage(fallback)) return fallback
  return 'The request could not be completed.'
}

function safeMessage(value: string): boolean {
  return !/stack|sql|postgres|password_hash|token|secret|ECONN/i.test(value)
}

export function errorFromResponse(status: number, body: ApiErrorBody | undefined): StaffApiError {
  const code = body?.error?.code ?? 'REQUEST_FAILED'
  return new StaffApiError(status, code, messageForStatus(status, code, body?.error?.message))
}

export function userSafeError(error: unknown): string {
  if (error instanceof StaffApiError) return error.message
  return 'The request could not be completed.'
}
