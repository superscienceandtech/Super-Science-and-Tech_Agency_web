export class HttpError extends Error {
  readonly status: number
  readonly code: string
  readonly details?: unknown

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message)
    this.status = status
    this.code = code
    this.details = details
  }
}

export function validationError(message: string, details?: unknown) {
  return new HttpError(400, 'VALIDATION_ERROR', message, details)
}

export function notFoundError(message: string) {
  return new HttpError(404, 'NOT_FOUND', message)
}

export function payloadTooLargeError() {
  return new HttpError(413, 'PAYLOAD_TOO_LARGE', 'The request body is too large.')
}

export function rateLimitError() {
  return new HttpError(429, 'RATE_LIMITED', 'Too many requests. Try again later.')
}

export function databaseError() {
  return new HttpError(503, 'DATABASE_UNAVAILABLE', 'The service is temporarily unavailable.')
}
