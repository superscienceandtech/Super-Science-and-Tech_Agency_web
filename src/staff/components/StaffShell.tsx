import { useState } from 'react'
import { Outlet, useLocation } from 'react-router'
import { StaffHeader } from './StaffHeader.tsx'
import { StaffSidebar } from './StaffSidebar.tsx'

export function StaffShell() {
  const { pathname } = useLocation()
  const [menuPath, setMenuPath] = useState(pathname)
  const [menuOpen, setMenuOpen] = useState(false)
  if (menuPath !== pathname) {
    setMenuPath(pathname)
    setMenuOpen(false)
  }

  return (
    <div className="staff-app">
      <a className="skip-link" href="#main">
        Skip to main content
      </a>
      <StaffHeader menuOpen={menuOpen} onToggleMenu={() => setMenuOpen((open) => !open)} />
      <div className="staff-frame">
        <StaffSidebar id="staff-sidebar" open={menuOpen} onNavigate={() => setMenuOpen(false)} />
        <main id="main" className="staff-main" tabIndex={-1}>
          <Outlet />
        </main>
      </div>
    </div>
  )
}
