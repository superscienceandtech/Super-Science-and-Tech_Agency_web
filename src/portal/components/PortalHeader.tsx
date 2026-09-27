import { Link, NavLink } from 'react-router'
import { site } from '../../content/site.ts'
import { unreadAccessibleLabel, unreadBadgeText } from '../../lib/supportFormat.ts'
import { useClientAuth } from '../auth/ClientAuthContext.ts'
import { usePortalUnread } from '../notifications/UnreadContext.ts'

type PortalHeaderProps = {
  menuOpen: boolean
  onToggleMenu: () => void
}

export function PortalHeader({ menuOpen, onToggleMenu }: PortalHeaderProps) {
  const { session } = useClientAuth()
  const { unread } = usePortalUnread()
  const badge = unreadBadgeText(unread)
  return (
    <header className="portal-header">
      <Link className="wordmark" to="/portal" aria-label={`${site.name} portal home`}>
        <span className="mark" aria-hidden="true">
          S
        </span>
        <span>
          SUPER SCIENCE
          <br />
          <b>+ TECH</b>
        </span>
      </Link>
      <p className="portal-header-org">{session?.activeOrganization?.name ?? 'Select an organization'}</p>
      {session?.activeOrganization ? (
        <NavLink className="portal-notify-link" to="/portal/notifications" aria-label={unreadAccessibleLabel(unread)}>
          <span aria-hidden="true">Notifications</span>
          {badge ? (
            <span className="portal-notify-badge" aria-hidden="true">
              {badge}
            </span>
          ) : null}
        </NavLink>
      ) : null}
      <button
        className="portal-menu-toggle"
        type="button"
        aria-expanded={menuOpen}
        aria-controls="portal-sidebar"
        onClick={onToggleMenu}
      >
        {menuOpen ? 'Close' : 'Menu'}
      </button>
    </header>
  )
}
