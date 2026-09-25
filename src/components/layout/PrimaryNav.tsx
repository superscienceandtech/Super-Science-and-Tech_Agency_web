import type { RefObject } from 'react'
import { NavLink, useLocation } from 'react-router'
import { primaryNav } from '../../content/navigation.ts'
import { site } from '../../content/site.ts'
import type { MegaPanelId } from '../../content/types.ts'
import type { StartProjectHandler } from '../types.ts'
import { Button } from '../ui/Button.tsx'
import { MegaMenu } from './MegaMenu.tsx'

type PrimaryNavProps = {
  open: boolean
  menuPanel: MegaPanelId | null
  onTogglePanel: (panel: MegaPanelId) => void
  onClose: () => void
  onStartProject: StartProjectHandler
  solutionsTriggerRef: RefObject<HTMLButtonElement | null>
  capabilitiesTriggerRef: RefObject<HTMLButtonElement | null>
}

export function PrimaryNav({
  open,
  menuPanel,
  onTogglePanel,
  onClose,
  onStartProject,
  solutionsTriggerRef,
  capabilitiesTriggerRef,
}: PrimaryNavProps) {
  const { pathname } = useLocation()
  const solutionsCurrent = pathname === '/solutions' || pathname.startsWith('/solutions/')
  const capabilitiesCurrent = pathname === '/capabilities' || pathname.startsWith('/capabilities/')

  return (
    <nav id="primary-nav" className={open ? 'primary-nav is-open' : 'primary-nav'} aria-label="Primary navigation">
      <button
        className={solutionsCurrent ? 'nav-menu-trigger is-current' : 'nav-menu-trigger'}
        type="button"
        ref={solutionsTriggerRef}
        aria-expanded={menuPanel === 'solutions'}
        aria-controls="mega-menu"
        onClick={() => onTogglePanel('solutions')}
      >
        Solutions <span aria-hidden="true">v</span>
      </button>
      <button
        className={capabilitiesCurrent ? 'nav-menu-trigger is-current' : 'nav-menu-trigger'}
        type="button"
        ref={capabilitiesTriggerRef}
        aria-expanded={menuPanel === 'capabilities'}
        aria-controls="mega-menu"
        onClick={() => onTogglePanel('capabilities')}
      >
        Capabilities <span aria-hidden="true">v</span>
      </button>

      <MegaMenu panel={menuPanel} onNavigate={onClose} />

      {primaryNav.map((link) => (
        <NavLink key={link.id} to={link.href} onClick={onClose}>
          {link.label}
        </NavLink>
      ))}

      <button className="nav-login" type="button" onClick={() => window.alert(site.clientLoginNotice)}>
        {site.clientLoginLabel}
      </button>
      <Button variant="small" withArrow onClick={onStartProject}>
        Start a project
      </Button>
    </nav>
  )
}
