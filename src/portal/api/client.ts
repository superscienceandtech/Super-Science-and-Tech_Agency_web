import { errorFromResponse, PortalApiError } from '../lib/errors.ts'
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
  const url = new URL(path.startsWith('/') ? path : `/${path}`, origin || 'http://portal.local')
  if (query) {
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined) url.searchParams.set(key, String(value))
    }
  }
  return origin ? url.toString() : `${url.pathname}${url.search}`
}

export type PortalFetch = typeof fetch

export type PortalRequestOptions = {
  method?: string
  body?: unknown
  query?: Record<string, string | number | undefined>
  accept?: string
  fetchFn?: PortalFetch
}

async function readJson(response: Response): Promise<ApiErrorBody | Record<string, unknown>> {
  const text = await response.text()
  if (!text) return {}
  try {
    return JSON.parse(text) as ApiErrorBody
  } catch {
    return {}
  }
}

export async function portalRequest<T>(path: string, options: PortalRequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = {
    Accept: options.accept ?? 'application/json',
  }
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
  if (options.accept && options.accept !== 'application/json') {
    return response as T
  }
  return (await readJson(response)) as T
}

export async function portalForm<T>(path: string, body: FormData, fetchFn: PortalFetch = fetch): Promise<T> {
  const response = await fetchFn(apiUrl(path), {
    method: 'POST',
    credentials: 'include',
    headers: { Accept: 'application/json' },
    body,
  })
  if (!response.ok) {
    const payload = (await readJson(response)) as ApiErrorBody
    throw errorFromResponse(response.status, payload)
  }
  return (await readJson(response)) as T
}

export async function portalBlob(path: string, fetchFn: PortalFetch = fetch): Promise<Blob> {
  const response = await fetchFn(apiUrl(path), {
    method: 'GET',
    credentials: 'include',
    headers: { Accept: '*/*' },
  })
  if (!response.ok) {
    const payload = (await readJson(response)) as ApiErrorBody
    throw errorFromResponse(response.status, payload)
  }
  return response.blob()
}

export function assertNoSessionStorageUse() {
  if (typeof localStorage !== 'undefined' && localStorage.getItem('sst_client_session')) {
    throw new PortalApiError(500, 'CLIENT_STORAGE', 'Client session must not be stored in localStorage.')
  }
  if (typeof sessionStorage !== 'undefined' && sessionStorage.getItem('sst_client_session')) {
    throw new PortalApiError(500, 'CLIENT_STORAGE', 'Client session must not be stored in sessionStorage.')
  }
}
