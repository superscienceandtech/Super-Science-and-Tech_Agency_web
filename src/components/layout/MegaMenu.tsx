import { Link } from 'react-router'
import { capabilities } from '../../content/capabilities.ts'
import { megaPanels } from '../../content/navigation.ts'
import { solutions } from '../../content/solutions.ts'
import type { MegaPanelId } from '../../content/types.ts'

type MegaMenuProps = {
  panel: MegaPanelId | null
  onNavigate: () => void
}

export function MegaMenu({ panel, onNavigate }: MegaMenuProps) {
  const copy = megaPanels.find((item) => item.id === panel) ?? megaPanels[1]
  const links =
    panel === 'solutions'
      ? solutions.slice(0, 5).map((solution) => ({
          key: solution.id,
          label: solution.title,
          href: `/solutions/${solution.slug}`,
        }))
      : capabilities.slice(0, 5).map((capability) => ({
          key: capability.id,
          label: capability.title,
          href: `/capabilities/${capability.slug}`,
        }))

  return (
    <div
      id="mega-menu"
      className="mega-menu"
      hidden={!panel}
      role="region"
      aria-label={panel ? `${copy.label} menu` : undefined}
    >
      <div>
        <p className="mega-kicker">{copy.kicker}</p>
        <p className="mega-title">
          <Link to={copy.href} onClick={onNavigate}>
            {copy.title}
          </Link>
        </p>
        <p>{copy.text}</p>
      </div>
      <div className="mega-links">
        {links.map((link) => (
          <Link key={link.key} to={link.href} onClick={onNavigate}>
            <span>{link.label}</span>
            <b aria-hidden="true">{'->'}</b>
          </Link>
        ))}
      </div>
    </div>
  )
}
