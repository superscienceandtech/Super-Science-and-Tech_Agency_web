import { Link } from 'react-router'
import { useStaffAuth } from '../auth/StaffAuthContext.ts'

export function StaffHeader({ menuOpen, onToggleMenu }: { menuOpen: boolean; onToggleMenu: () => void }) {
  const { session, logout } = useStaffAuth()
  const orgCount = session?.organizations.length ?? 0
  return (
    <header className="staff-header">
      <Link className="staff-brand" to="/staff">
        Staff workspace
      </Link>
      <p className="staff-header-org">
        {orgCount === 0 ? 'No organization membership' : `${orgCount} organization membership${orgCount === 1 ? '' : 's'}`}
      </p>
      <button
        className="staff-menu-toggle"
        type="button"
        aria-expanded={menuOpen}
        aria-controls="staff-sidebar"
        onClick={onToggleMenu}
      >
        {menuOpen ? 'Close' : 'Menu'}
      </button>
      <button className="button button-small" type="button" onClick={() => void logout()}>
        Sign out
      </button>
    </header>
  )
}
