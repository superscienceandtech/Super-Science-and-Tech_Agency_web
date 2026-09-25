export function isStaffPath(path: string): boolean {
  return path === '/staff' || path.startsWith('/staff/')
}

export function safeStaffReturnPath(value: string | null | undefined): string {
  if (!value) return '/staff'
  const path = value.split('#')[0] ?? ''
  if (!path.startsWith('/staff')) return '/staff'
  if (path.startsWith('//') || path.includes('://')) return '/staff'
  if (path === '/staff/login') return '/staff'
  return path
}

export function staffLoginPath(returnPath?: string): string {
  const next = safeStaffReturnPath(returnPath)
  if (next === '/staff') return '/staff/login'
  return `/staff/login?next=${encodeURIComponent(next)}`
}
