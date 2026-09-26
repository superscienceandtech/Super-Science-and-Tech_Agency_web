import { useState } from 'react'
import { Outlet, useLocation } from 'react-router'
import { OrganizationScopeProvider } from '../scope/OrganizationScopeProvider.tsx'
import { OrganizationScopeBar } from './OrganizationScopeBar.tsx'
import { StaffHeader } from './StaffHeader.tsx'
import { StaffSidebar } from './StaffSidebar.tsx'

const SCOPED_PATHS = ['/staff', '/staff/leads', '/staff/companies', '/staff/contacts', '/staff/activities']

export function StaffShell() {
  const { pathname } = useLocation()
  const [menuPath, setMenuPath] = useState(pathname)
  const [menuOpen, setMenuOpen] = useState(false)
  if (menuPath !== pathname) {
    setMenuPath(pathname)
    setMenuOpen(false)
  }
  const scoped = SCOPED_PATHS.includes(pathname.replace(/\/+$/, '') || '/staff')

  return (
    <OrganizationScopeProvider>
      <div className="staff-app">
        <a className="skip-link" href="#main">
          Skip to main content
        </a>
        <StaffHeader menuOpen={menuOpen} onToggleMenu={() => setMenuOpen((open) => !open)} />
        <div className="staff-frame">
          <StaffSidebar id="staff-sidebar" open={menuOpen} onNavigate={() => setMenuOpen(false)} />
          <main id="main" className="staff-main" tabIndex={-1}>
            {scoped ? <OrganizationScopeBar /> : null}
            <Outlet />
          </main>
        </div>
      </div>
    </OrganizationScopeProvider>
  )
}
