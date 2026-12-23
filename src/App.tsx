import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import type { MouseEvent as ReactMouseEvent } from 'react'
import { useLocation } from 'react-router'
import { AppShell } from './components/layout/AppShell.tsx'
import { SiteFooter } from './components/layout/SiteFooter.tsx'
import { SiteHeader } from './components/layout/SiteHeader.tsx'
import { ProjectIntakeProvider } from './components/intake/ProjectIntakeProvider.tsx'
import { ProjectIntakeModal } from './components/intake/ProjectIntakeModal.tsx'
import { ErrorBoundary } from './components/system/ErrorBoundary.tsx'
import { isPortalPath } from './portal/auth/paths.ts'
import { isStaffPath } from './staff/auth/paths.ts'
import { AppRoutes } from './routes.tsx'

// The public site is prerendered and must not ship staff or portal code. These apps never render on public paths.
const StaffApp = lazy(() => import('./staff/StaffApp.tsx').then((module) => ({ default: module.StaffApp })))
const PortalApp = lazy(() => import('./portal/PortalApp.tsx').then((module) => ({ default: module.PortalApp })))

function AppLoading({ className }: { className: string }) {
  return (
    <p className={className} role="status">
      Loading…
    </p>
  )
}

function RouteEffects() {
  const location = useLocation()
  const isFirst = useRef(true)

  useEffect(() => {
    if (isFirst.current) {
      isFirst.current = false
      return
    }
    if (location.hash) {
      document.querySelector(location.hash)?.scrollIntoView()
      return
    }
    window.scrollTo(0, 0)
    document.getElementById('main')?.focus({ preventScroll: true })
  }, [location.pathname, location.hash])

  return null
}

function App() {
  const { pathname } = useLocation()
  const [projectOpen, setProjectOpen] = useState(false)
  const projectOpenerRef = useRef<HTMLElement | null>(null)

  const openProject = (event: ReactMouseEvent<HTMLButtonElement>) => {
    projectOpenerRef.current = event.currentTarget
    setProjectOpen(true)
  }

  const handleProjectClose = () => {
    setProjectOpen(false)
    projectOpenerRef.current?.focus()
    projectOpenerRef.current = null
  }

  if (isStaffPath(pathname)) {
    return (
      <>
        <RouteEffects />
        <Suspense fallback={<AppLoading className="staff-status" />}>
          <StaffApp />
        </Suspense>
      </>
    )
  }

  if (isPortalPath(pathname)) {
    return (
      <>
        <RouteEffects />
        <Suspense fallback={<AppLoading className="portal-state" />}>
          <PortalApp />
        </Suspense>
      </>
    )
  }

  return (
    <ProjectIntakeProvider value={openProject}>
      <AppShell>
        <RouteEffects />
        <SiteHeader onStartProject={openProject} />
        <main id="main" tabIndex={-1}>
          <ErrorBoundary key={pathname}>
            <AppRoutes />
          </ErrorBoundary>
        </main>
        <SiteFooter />
        <ProjectIntakeModal open={projectOpen} onClose={handleProjectClose} />
      </AppShell>
    </ProjectIntakeProvider>
  )
}

export default App
