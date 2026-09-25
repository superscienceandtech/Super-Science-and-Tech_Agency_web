import { Link } from 'react-router'
import { site } from '../../content/site.ts'
import { useClientAuth } from '../auth/ClientAuthContext.ts'

type PortalHeaderProps = {
  menuOpen: boolean
  onToggleMenu: () => void
}

export function PortalHeader({ menuOpen, onToggleMenu }: PortalHeaderProps) {
  const { session } = useClientAuth()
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
