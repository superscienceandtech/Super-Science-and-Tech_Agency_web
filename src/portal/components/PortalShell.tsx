import { useState } from 'react'
import { Outlet, useLocation } from 'react-router'
import { PortalUnreadProvider } from '../notifications/UnreadProvider.tsx'
import { PortalErrorBoundary } from './PortalErrorBoundary.tsx'
import { PortalHeader } from './PortalHeader.tsx'
import { PortalSidebar } from './PortalSidebar.tsx'

export function PortalShell() {
  const { pathname } = useLocation()
  const [menuPath, setMenuPath] = useState(pathname)
  const [menuOpen, setMenuOpen] = useState(false)
  if (menuPath !== pathname) {
    setMenuPath(pathname)
    setMenuOpen(false)
  }

  return (
    <PortalUnreadProvider>
      <div className="portal-app">
        <a className="skip-link" href="#main">
          Skip to main content
        </a>
        <PortalHeader menuOpen={menuOpen} onToggleMenu={() => setMenuOpen((open) => !open)} />
        <div className="portal-frame">
          <PortalSidebar id="portal-sidebar" open={menuOpen} onNavigate={() => setMenuOpen(false)} />
          <main id="main" className="portal-main" tabIndex={-1}>
            <PortalErrorBoundary>
              <Outlet />
            </PortalErrorBoundary>
          </main>
        </div>
      </div>
    </PortalUnreadProvider>
  )
}
