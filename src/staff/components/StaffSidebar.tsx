import { NavLink } from 'react-router'
import { useStaffAuth } from '../auth/StaffAuthContext.ts'
import {
  canReadActivities,
  canReadCompanies,
  canReadContacts,
  canReadLeads,
  canReadStaff,
} from '../lib/permissions.ts'

const linkClass = ({ isActive }: { isActive: boolean }) => (isActive ? 'is-current' : undefined)

export function StaffSidebar({ id, open, onNavigate }: { id: string; open: boolean; onNavigate: () => void }) {
  const { session } = useStaffAuth()
  return (
    <aside id={id} className={open ? 'staff-sidebar is-open' : 'staff-sidebar'} aria-label="Staff">
      <p className="staff-kicker">Operations</p>
      <nav>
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
        <NavLink to="/staff/organizations" className={linkClass} onClick={onNavigate}>
          Organizations
        </NavLink>
        {canReadStaff(session) ? (
          <NavLink to="/staff/users" className={linkClass} onClick={onNavigate}>
            Staff
          </NavLink>
        ) : null}
      </nav>
      <p className="staff-user-name">{session?.displayName}</p>
      <p className="staff-user-email">{session?.email}</p>
      <p className="staff-meta">{session?.roles.join(', ') || 'No role'}</p>
    </aside>
  )
}
