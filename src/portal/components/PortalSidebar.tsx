import { NavLink } from 'react-router'
import { OrganizationSwitcher } from './OrganizationSwitcher.tsx'
import { PortalUserMenu } from './PortalUserMenu.tsx'

const links = [
  { to: '/portal', label: 'Dashboard', end: true },
  { to: '/portal/projects', label: 'Projects' },
  { to: '/portal/documents', label: 'Documents' },
  { to: '/portal/messages', label: 'Messages' },
  { to: '/portal/security', label: 'Security' },
] as const

type PortalSidebarProps = {
  id: string
  open: boolean
  onNavigate: () => void
}

export function PortalSidebar({ id, open, onNavigate }: PortalSidebarProps) {
  return (
    <aside className={open ? 'portal-sidebar is-open' : 'portal-sidebar'} id={id}>
      <p className="portal-sidebar-kicker">Client workspace</p>
      <nav aria-label="Portal">
        {links.map((link) => (
          <NavLink key={link.to} to={link.to} end={'end' in link ? link.end : false} onClick={onNavigate}>
            {link.label}
          </NavLink>
        ))}
      </nav>
      <OrganizationSwitcher />
      <PortalUserMenu />
    </aside>
  )
}
