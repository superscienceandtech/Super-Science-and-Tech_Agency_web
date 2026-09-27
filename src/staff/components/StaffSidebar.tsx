import { NavLink } from 'react-router'
import { useStaffAuth } from '../auth/StaffAuthContext.ts'
import {
  canReadActivities,
  canReadAnalytics,
  canReadCommercial,
  canReadCompanies,
  canReadContacts,
  canReadLeads,
  canReadStaff,
  canReadSupport,
  hasPermission,
} from '../lib/permissions.ts'

const linkClass = ({ isActive }: { isActive: boolean }) => (isActive ? 'is-current' : undefined)

const COMMERCIAL_LINKS = [
  { to: '/staff/commercial/accounts', label: 'Accounts', permission: 'commercial.accounts.read' },
  { to: '/staff/commercial/proposals', label: 'Proposals', permission: 'commercial.proposals.read' },
  { to: '/staff/commercial/contracts', label: 'Contracts', permission: 'commercial.contracts.read' },
  { to: '/staff/commercial/invoices', label: 'Invoices', permission: 'commercial.invoices.read' },
  { to: '/staff/commercial/payments', label: 'Payments', permission: 'commercial.payments.read' },
] as const

export function StaffSidebar({ id, open, onNavigate }: { id: string; open: boolean; onNavigate: () => void }) {
  const { session } = useStaffAuth()
  return (
    <aside id={id} className={open ? 'staff-sidebar is-open' : 'staff-sidebar'} aria-label="Staff">
      <p className="staff-kicker">Operations</p>
      <nav aria-label="Operations">
        <NavLink to="/staff" end className={linkClass} onClick={onNavigate}>
          Dashboard
        </NavLink>
        {canReadLeads(session) ? (
          <NavLink to="/staff/leads" className={linkClass} onClick={onNavigate}>
            Leads
          </NavLink>
        ) : null}
        {canReadCompanies(session) ? (
          <NavLink to="/staff/companies" className={linkClass} onClick={onNavigate}>
            Companies
          </NavLink>
        ) : null}
        {canReadContacts(session) ? (
          <NavLink to="/staff/contacts" className={linkClass} onClick={onNavigate}>
            Contacts
          </NavLink>
        ) : null}
        {canReadActivities(session) ? (
          <NavLink to="/staff/activities" className={linkClass} onClick={onNavigate}>
            Activities
          </NavLink>
        ) : null}
        {canReadAnalytics(session) ? (
          <NavLink to="/staff/analytics" className={linkClass} onClick={onNavigate}>
            Analytics
          </NavLink>
        ) : null}
        <NavLink to="/staff/organizations" className={linkClass} onClick={onNavigate}>
          Organizations
        </NavLink>
        {canReadStaff(session) ? (
          <NavLink to="/staff/users" className={linkClass} onClick={onNavigate}>
            Staff
          </NavLink>
        ) : null}
      </nav>
      {canReadCommercial(session) ? (
        <>
          <p className="staff-kicker staff-sidebar-group">Commercial</p>
          <nav aria-label="Commercial">
            <NavLink to="/staff/commercial" end className={linkClass} onClick={onNavigate}>
              Overview
            </NavLink>
            {COMMERCIAL_LINKS.filter((link) => hasPermission(session, link.permission)).map((link) => (
              <NavLink key={link.to} to={link.to} className={linkClass} onClick={onNavigate}>
                {link.label}
              </NavLink>
            ))}
          </nav>
        </>
      ) : null}
      <p className="staff-kicker staff-sidebar-group">Service</p>
      <nav aria-label="Service">
        {canReadSupport(session) ? (
          <NavLink to="/staff/support" className={linkClass} onClick={onNavigate}>
            Support queue
          </NavLink>
        ) : null}
        <NavLink to="/staff/notifications" className={linkClass} onClick={onNavigate}>
          Notifications
        </NavLink>
      </nav>
      <p className="staff-user-name">{session?.displayName}</p>
      <p className="staff-user-email">{session?.email}</p>
      <p className="staff-meta">{session?.roles.join(', ') || 'No role'}</p>
    </aside>
  )
}
