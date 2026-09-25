import type { ApiErrorBody } from '../types.ts'

export class PortalApiError extends Error {
  readonly status: number
  readonly code: string

  constructor(status: number, code: string, message: string) {
    super(message)
    this.status = status
    this.code = code
  }
}

export function messageForStatus(status: number, code = '', fallback?: string): string {
  if (status === 401) return 'Your session has expired. Sign in again.'
  if (status === 403) return 'You do not have permission to do that.'
  if (status === 404) return 'That item is not available.'
  if (status === 409) return 'This record is in a conflicting state. Refresh and try again.'
  if (status === 429) return 'Too many requests. Wait a moment and try again.'
  if (code === 'STORAGE_UNAVAILABLE' || status === 503) {
    return 'The document is temporarily unavailable.'
  }
  if (status >= 500) return 'The service is temporarily unavailable. Try again shortly.'
  if (fallback && !/stack|sql|postgres|storage_key|bucket|ECONN/i.test(fallback)) return fallback
  return 'The request could not be completed.'
}

export function errorFromResponse(status: number, body: ApiErrorBody | undefined): PortalApiError {
  const code = body?.error?.code ?? 'REQUEST_FAILED'
  return new PortalApiError(status, code, messageForStatus(status, code, body?.error?.message))
}

export function userSafeError(error: unknown): string {
  if (error instanceof PortalApiError) return error.message
  return 'The request could not be completed.'
}
