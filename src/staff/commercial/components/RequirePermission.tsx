import type { ReactNode } from 'react'
import { useLocation } from 'react-router'
import { PageMeta } from '../../../components/seo/PageMeta.tsx'
import { useStaffAuth } from '../../auth/StaffAuthContext.ts'
import { EmptyState } from '../../components/EmptyState.tsx'
import { hasPermission } from '../../lib/permissions.ts'
import type { StaffPermission } from '../../types.ts'

/** Skips loading a view the role cannot read. The API still enforces the same permission. */
export function RequirePermission({ permission, children }: { permission: StaffPermission; children: ReactNode }) {
  const { session } = useStaffAuth()
  const { pathname } = useLocation()
  if (hasPermission(session, permission)) return children
  return (
    <section className="staff-page">
      <PageMeta path={pathname} />
      <h1>No access</h1>
      <EmptyState title="Not available for your role" message="Your staff role does not include access to these records." />
    </section>
  )
}
