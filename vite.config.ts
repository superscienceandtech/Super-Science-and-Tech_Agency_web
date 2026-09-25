import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

/**
 * Applied to the Vite server and preview only.
 * These are not production host headers. Production must set headers at the HTTPS edge.
 * Dev CSP is omitted: Vite HMR would break under a strict script policy.
 */
const securityHeaders = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Frame-Options': 'DENY',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
}

/** Preview-only CSP. JSON-LD in index.html is an inline script, so script-src allows 'unsafe-inline'. */
const previewHeaders = {
  ...securityHeaders,
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self'; font-src 'self'; img-src 'self' data:; connect-src 'self' http://127.0.0.1:3001 http://localhost:3001; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
}

const apiProxy = {
  '/api': {
    target: 'http://127.0.0.1:3001',
    changeOrigin: false,
  },
}

export default defineConfig({
  plugins: [react()],
  server: { headers: securityHeaders, proxy: apiProxy },
  preview: { headers: previewHeaders, proxy: apiProxy },
})
