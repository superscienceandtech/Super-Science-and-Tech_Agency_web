import type { ReactNode } from 'react'

type AppShellProps = {
  children: ReactNode
}

export function AppShell({ children }: AppShellProps) {
  return (
    <div className="site-shell" id="top">
      <a className="skip-link" href="#main">
        Skip to main content
      </a>
      {children}
    </div>
  )
}
