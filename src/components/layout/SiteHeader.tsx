import { useEffect, useRef, useState } from 'react'
import type { KeyboardEvent as ReactKeyboardEvent } from 'react'
import { Link, useLocation } from 'react-router'
import { site } from '../../content/site.ts'
import type { MegaPanelId } from '../../content/types.ts'
import type { StartProjectHandler } from '../types.ts'
import { PrimaryNav } from './PrimaryNav.tsx'

/** Must match the collapsed-navigation media query in styles/responsive.css. */
const MOBILE_NAV_QUERY = '(max-width: 1100px)'

type SiteHeaderProps = {
  onStartProject: StartProjectHandler
}

export function SiteHeader({ onStartProject }: SiteHeaderProps) {
  const { pathname } = useLocation()
  const [menuOpen, setMenuOpen] = useState(false)
  const [menuPanel, setMenuPanel] = useState<MegaPanelId | null>(null)
  const [menuPath, setMenuPath] = useState(pathname)

  const headerRef = useRef<HTMLElement>(null)
  const menuToggleRef = useRef<HTMLButtonElement>(null)
  const solutionsTriggerRef = useRef<HTMLButtonElement>(null)
  const capabilitiesTriggerRef = useRef<HTMLButtonElement>(null)

  const closeMenus = () => {
    setMenuOpen(false)
    setMenuPanel(null)
  }

  const handleStartProject: StartProjectHandler = (event) => {
    closeMenus()
    onStartProject(event)
  }

  const togglePanel = (panel: MegaPanelId) => setMenuPanel(menuPanel === panel ? null : panel)

  const handleHeaderKeyDown = (event: ReactKeyboardEvent<HTMLElement>) => {
    if (event.key !== 'Escape') return
    if (menuPanel) {
      event.preventDefault()
      const trigger = menuPanel === 'solutions' ? solutionsTriggerRef.current : capabilitiesTriggerRef.current
      setMenuPanel(null)
      trigger?.focus()
      return
    }
    if (menuOpen) {
      event.preventDefault()
      setMenuOpen(false)
      menuToggleRef.current?.focus()
    }
  }

  if (menuPath !== pathname) {
    setMenuPath(pathname)
    setMenuOpen(false)
    setMenuPanel(null)
  }

  useEffect(() => {
    if (!menuPanel && !menuOpen) return
    const onPointerDown = (event: PointerEvent) => {
      if (headerRef.current && !headerRef.current.contains(event.target as Node)) closeMenus()
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [menuPanel, menuOpen])

  useEffect(() => {
    const media = window.matchMedia(MOBILE_NAV_QUERY)
    const sync = () => {
      const lock = menuOpen && media.matches
      document.body.classList.toggle('nav-open', lock)
      if (menuOpen && !media.matches) setMenuOpen(false)
    }
    sync()
    media.addEventListener('change', sync)
    return () => {
      media.removeEventListener('change', sync)
      document.body.classList.remove('nav-open')
    }
  }, [menuOpen])

  return (
    <header className="site-header" ref={headerRef} onKeyDown={handleHeaderKeyDown}>
      <Link className="wordmark" to="/" aria-label={`${site.name} home`} onClick={closeMenus}>
        <span className="mark" aria-hidden="true">S</span>
        <span>
          SUPER SCIENCE
          <br />
          <b>+ TECH</b>
        </span>
      </Link>

      <button
        className="menu-toggle"
        type="button"
        ref={menuToggleRef}
        aria-expanded={menuOpen}
        aria-controls="primary-nav"
        onClick={() => setMenuOpen(!menuOpen)}
      >
        <span>{menuOpen ? 'Close' : 'Menu'}</span>
        <i aria-hidden="true">{menuOpen ? 'x' : '::'}</i>
      </button>

      <PrimaryNav
        open={menuOpen}
        menuPanel={menuPanel}
        onTogglePanel={togglePanel}
        onClose={closeMenus}
        onStartProject={handleStartProject}
        solutionsTriggerRef={solutionsTriggerRef}
        capabilitiesTriggerRef={capabilitiesTriggerRef}
      />
    </header>
  )
}
