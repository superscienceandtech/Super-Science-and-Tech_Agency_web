import { Link, NavLink } from 'react-router'
import { unreadAccessibleLabel, unreadBadgeText } from '../../lib/supportFormat.ts'
import { useStaffAuth } from '../auth/StaffAuthContext.ts'
import { useStaffUnread } from '../notifications/UnreadContext.ts'

export function StaffHeader({ menuOpen, onToggleMenu }: { menuOpen: boolean; onToggleMenu: () => void }) {
  const { session, logout } = useStaffAuth()
  const { unread } = useStaffUnread()
  const badge = unreadBadgeText(unread)
  const orgCount = session?.organizations.length ?? 0
  return (
    <header className="staff-header">
      <Link className="staff-brand" to="/staff">
        Staff workspace
      </Link>
      <p className="staff-header-org">
        {orgCount === 0 ? 'No organization membership' : `${orgCount} organization membership${orgCount === 1 ? '' : 's'}`}
      </p>
      <NavLink className="staff-notify-link" to="/staff/notifications" aria-label={unreadAccessibleLabel(unread)}>
        <span aria-hidden="true">Notifications</span>
        {badge ? (
          <span className="staff-notify-badge" aria-hidden="true">
            {badge}
          </span>
        ) : null}
      </NavLink>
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
