import { Navigate, Outlet, useLocation } from 'react-router'
import { ErrorState } from '../components/ErrorState.tsx'
import { LoadingState } from '../components/LoadingState.tsx'
import { useClientAuth } from './ClientAuthContext.ts'
import { loginPath } from './paths.ts'

export function RequireClientAuth() {
  const { status, error, refresh } = useClientAuth()
  const location = useLocation()

  if (status === 'loading') return <LoadingState label="Checking your session" />
  if (status === 'error') {
    return <ErrorState message={error ?? 'The portal could not confirm your session.'} onRetry={() => void refresh()} />
  }
  if (status === 'unauthenticated') {
    return <Navigate to={loginPath(`${location.pathname}${location.search}`)} replace />
  }
  return <Outlet />
}
