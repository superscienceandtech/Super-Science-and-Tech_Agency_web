import { NavLink } from 'react-router'
import { useClientAuth } from '../auth/ClientAuthContext.ts'
import { visiblePortalLinks } from '../lib/permissions.ts'
import { OrganizationSwitcher } from './OrganizationSwitcher.tsx'
import { PortalUserMenu } from './PortalUserMenu.tsx'

const links = [
  { to: '/portal', label: 'Dashboard', end: true },
  { to: '/portal/projects', label: 'Projects' },
  { to: '/portal/documents', label: 'Documents' },
  { to: '/portal/messages', label: 'Messages' },
  { to: '/portal/analytics', label: 'Analytics', permission: 'portal.analytics.read' },
  { to: '/portal/commercial', label: 'Billing overview', permission: 'portal.commercial.read' },
  { to: '/portal/proposals', label: 'Proposals', permission: 'portal.proposals.read' },
  { to: '/portal/contracts', label: 'Contracts', permission: 'portal.contracts.read' },
  { to: '/portal/invoices', label: 'Invoices', permission: 'portal.invoices.read' },
  { to: '/portal/payments', label: 'Payments', permission: 'portal.payments.read' },
  { to: '/portal/support', label: 'Support', permission: 'portal.support.read' },
  { to: '/portal/notifications', label: 'Notifications' },
  { to: '/portal/security', label: 'Security' },
] as const

type PortalSidebarProps = {
  id: string
  open: boolean
  onNavigate: () => void
}

export function PortalSidebar({ id, open, onNavigate }: PortalSidebarProps) {
  const { session } = useClientAuth()
  return (
    <aside className={open ? 'portal-sidebar is-open' : 'portal-sidebar'} id={id}>
      <p className="portal-sidebar-kicker">Client workspace</p>
      <nav aria-label="Portal">
        {visiblePortalLinks(session, links).map((link) => (
          <NavLink key={link.to} to={link.to} end={link.end ?? false} onClick={onNavigate}>
            {link.label}
          </NavLink>
        ))}
      </nav>
      <OrganizationSwitcher />
      <PortalUserMenu />
    </aside>
  )
}
