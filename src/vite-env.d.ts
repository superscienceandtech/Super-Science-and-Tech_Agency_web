/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Absolute URL of the project-intake endpoint. When unset, the form falls back to a mailto draft. */
  readonly VITE_INTAKE_ENDPOINT?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
