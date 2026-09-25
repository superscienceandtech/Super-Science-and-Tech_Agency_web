import { useRef, useState } from 'react'
import type { MouseEvent as ReactMouseEvent } from 'react'
import { AppShell } from './components/layout/AppShell.tsx'
import { SiteFooter } from './components/layout/SiteFooter.tsx'
import { SiteHeader } from './components/layout/SiteHeader.tsx'
import { ProjectIntakeModal } from './components/intake/ProjectIntakeModal.tsx'
import { HomePage } from './pages/HomePage.tsx'

function App() {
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

  return (
    <AppShell>
      <SiteHeader onStartProject={openProject} />
      <main id="main" tabIndex={-1}>
        <HomePage onStartProject={openProject} />
      </main>
      <SiteFooter />
      <ProjectIntakeModal open={projectOpen} onClose={handleProjectClose} />
    </AppShell>
  )
}

export default App
