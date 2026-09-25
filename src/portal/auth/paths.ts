export function isPortalPath(path: string): boolean {
  return path === '/portal' || path.startsWith('/portal/')
}

export function isPortalLoginPath(path: string): boolean {
  return path === '/portal/login'
}

export function safePortalReturnPath(value: string | null | undefined): string {
  if (!value) return '/portal'
  const path = value.split('#')[0] ?? ''
  if (!path.startsWith('/portal')) return '/portal'
  if (path.startsWith('//') || path.includes('://')) return '/portal'
  if (path === '/portal/login') return '/portal'
  return path
}

export function loginPath(returnPath?: string): string {
  const next = safePortalReturnPath(returnPath)
  if (next === '/portal') return '/portal/login'
  return `/portal/login?next=${encodeURIComponent(next)}`
}
