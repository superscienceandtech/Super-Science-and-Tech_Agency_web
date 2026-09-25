import { errorFromResponse, StaffApiError } from '../lib/errors.ts'
import type { ApiErrorBody } from '../types.ts'

export function getApiOrigin(): string {
  const configured = import.meta.env?.VITE_API_ORIGIN
  if (typeof configured === 'string' && configured.trim()) {
    return configured.trim().replace(/\/+$/, '')
  }
  return ''
}

export function apiUrl(path: string, query?: Record<string, string | number | undefined>): string {
  const origin = getApiOrigin()
  const url = new URL(path.startsWith('/') ? path : `/${path}`, origin || 'http://staff.local')
  if (query) {
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined) url.searchParams.set(key, String(value))
    }
  }
  return origin ? url.toString() : `${url.pathname}${url.search}`
}

export type StaffFetch = typeof fetch

async function readJson(response: Response): Promise<ApiErrorBody | Record<string, unknown>> {
  const text = await response.text()
  if (!text) return {}
  try {
    return JSON.parse(text) as ApiErrorBody
  } catch {
    return {}
  }
}

export async function staffRequest<T>(
  path: string,
  options: {
    method?: string
    body?: unknown
    query?: Record<string, string | number | undefined>
    fetchFn?: StaffFetch
  } = {},
): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' }
  if (options.body !== undefined) headers['Content-Type'] = 'application/json'
  const response = await (options.fetchFn ?? fetch)(apiUrl(path, options.query), {
    method: options.method ?? 'GET',
    credentials: 'include',
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  })
  if (response.status === 204) return undefined as T
  if (!response.ok) {
    const payload = (await readJson(response)) as ApiErrorBody
    throw errorFromResponse(response.status, payload)
  }
  return (await readJson(response)) as T
}

export function assertNoSessionStorageUse() {
  if (typeof localStorage !== 'undefined' && localStorage.getItem('sst_staff_session')) {
    throw new StaffApiError(500, 'CLIENT_STORAGE', 'Staff session must not be stored in localStorage.')
  }
  if (typeof sessionStorage !== 'undefined' && sessionStorage.getItem('sst_staff_session')) {
    throw new StaffApiError(500, 'CLIENT_STORAGE', 'Staff session must not be stored in sessionStorage.')
  }
}
