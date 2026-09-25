import type { Capability } from '../../content/types.ts'
import { StatusLabel } from '../ui/StatusLabel.tsx'
import { TextLink } from '../ui/TextLink.tsx'

type CapabilityRowProps = {
  capability: Capability
  expanded: boolean
  onToggle: () => void
}

export function CapabilityRow({ capability, expanded, onToggle }: CapabilityRowProps) {
  const detailId = `capability-detail-${capability.number}`

  return (
    <article className={expanded ? 'capability-row is-expanded' : 'capability-row'}>
      <h3 className="capability-heading">
        <button
          className="capability-toggle"
          type="button"
          aria-expanded={expanded}
          aria-controls={detailId}
          onClick={onToggle}
        >
          <span className="card-number">{capability.number}</span>
          <span className="capability-title">{capability.title}</span>
          <StatusLabel mode={capability.mode} />
          <span className="capability-summary">{capability.summary}</span>
          <b aria-hidden="true">{expanded ? '-' : '+'}</b>
        </button>
      </h3>
      {expanded && (
        <div className="capability-detail" id={detailId}>
          <div className="capability-items">
            {capability.items.map((item) => (
              <span key={item}>{item}</span>
            ))}
          </div>
          <div className="capability-detail-links">
            <TextLink variant="light" href={`/capabilities/${capability.slug}`} withArrow>
              View this capability
            </TextLink>
            <TextLink variant="light" href="/contact" withArrow>
              Discuss this capability
            </TextLink>
          </div>
        </div>
      )}
    </article>
  )
}
