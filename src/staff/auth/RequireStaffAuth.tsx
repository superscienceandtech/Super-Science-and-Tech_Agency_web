import { Navigate, Outlet, useLocation } from 'react-router'
import { ErrorState } from '../components/ErrorState.tsx'
import { LoadingState } from '../components/LoadingState.tsx'
import { staffLoginPath } from './paths.ts'
import { useStaffAuth } from './StaffAuthContext.ts'

export function RequireStaffAuth() {
  const { status, error, refresh } = useStaffAuth()
  const location = useLocation()

  if (status === 'loading') return <LoadingState label="Checking your session" />
  if (status === 'error') {
    return <ErrorState message={error ?? 'The workspace could not confirm your session.'} onRetry={() => void refresh()} />
  }
  if (status === 'unauthenticated') {
    return <Navigate to={staffLoginPath(`${location.pathname}${location.search}`)} replace />
  }
  return <Outlet />
}
