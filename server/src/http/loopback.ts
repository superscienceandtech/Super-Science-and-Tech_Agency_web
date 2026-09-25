const LOOPBACK_HOSTS = new Set(['127.0.0.1', '::1', 'localhost'])

export function isLoopbackHost(host: string): boolean {
  const normalized = host.trim().toLowerCase()
  if (LOOPBACK_HOSTS.has(normalized)) return true
  return normalized.startsWith('127.')
}
