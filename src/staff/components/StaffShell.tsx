import { useState } from 'react'
import { Outlet, useLocation } from 'react-router'
import { StaffUnreadProvider } from '../notifications/UnreadProvider.tsx'
import { OrganizationScopeProvider } from '../scope/OrganizationScopeProvider.tsx'
import { OrganizationScopeBar } from './OrganizationScopeBar.tsx'
import { StaffHeader } from './StaffHeader.tsx'
import { StaffSidebar } from './StaffSidebar.tsx'

const SCOPED_PATHS = ['/staff', '/staff/leads', '/staff/companies', '/staff/contacts', '/staff/activities']
const COMMERCIAL_SCOPED_PATHS = [
  '/staff/commercial',
  '/staff/commercial/accounts',
  '/staff/commercial/proposals',
  '/staff/commercial/contracts',
  '/staff/commercial/invoices',
  '/staff/commercial/payments',
]

export function StaffShell() {
  const { pathname } = useLocation()
  const [menuPath, setMenuPath] = useState(pathname)
  const [menuOpen, setMenuOpen] = useState(false)
  if (menuPath !== pathname) {
    setMenuPath(pathname)
    setMenuOpen(false)
  }
  const normalized = pathname.replace(/\/+$/, '') || '/staff'
  const scoped = SCOPED_PATHS.includes(normalized)
  const commercialScoped = COMMERCIAL_SCOPED_PATHS.includes(normalized)

  return (
    <OrganizationScopeProvider>
      <StaffUnreadProvider>
        <div className="staff-app">
          <a className="skip-link" href="#main">
            Skip to main content
          </a>
          <StaffHeader menuOpen={menuOpen} onToggleMenu={() => setMenuOpen((open) => !open)} />
          <div className="staff-frame">
            <StaffSidebar id="staff-sidebar" open={menuOpen} onNavigate={() => setMenuOpen(false)} />
            <main id="main" className="staff-main" tabIndex={-1}>
              {scoped ? <OrganizationScopeBar /> : null}
              {commercialScoped ? <OrganizationScopeBar variant="commercial" /> : null}
              <Outlet />
            </main>
          </div>
        </div>
      </StaffUnreadProvider>
    </OrganizationScopeProvider>
  )
}
