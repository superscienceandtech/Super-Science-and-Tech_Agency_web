/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Absolute URL of the project-intake endpoint. When unset, the form falls back to a mailto draft. */
  readonly VITE_INTAKE_ENDPOINT?: string
  /** Optional API origin for the client portal. Empty uses same-origin `/api` via the Vite proxy. */
  readonly VITE_API_ORIGIN?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
