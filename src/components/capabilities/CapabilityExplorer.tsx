import { useState } from 'react'
import { capabilities, capabilitySection } from '../../content/capabilities.ts'
import { Legend } from '../ui/Legend.tsx'
import { SectionHeading } from '../ui/SectionHeading.tsx'
import { CapabilityRow } from './CapabilityRow.tsx'

type CapabilityExplorerProps = {
  headingLevel?: 'h1' | 'h2'
}

export function CapabilityExplorer({ headingLevel = 'h2' }: CapabilityExplorerProps) {
  const [expandedCapability, setExpandedCapability] = useState('01')

  return (
    <section className="dark-band" id={headingLevel === 'h2' ? capabilitySection.id : undefined}>
      <div className="section-pad capability-explorer">
        <SectionHeading
          headingLevel={headingLevel}
          eyebrow={capabilitySection.eyebrow}
          title={
            <>
              {capabilitySection.title}
              <br />
              <span>{capabilitySection.titleAccent}</span>
            </>
          }
          lede={capabilitySection.lede}
        />
        <Legend />
        <div className="capability-list">
          {capabilities.map((capability) => {
            const expanded = expandedCapability === capability.number
            return (
              <CapabilityRow
                key={capability.id}
                capability={capability}
                expanded={expanded}
                onToggle={() => setExpandedCapability(expanded ? '' : capability.number)}
              />
            )
          })}
        </div>
      </div>
    </section>
  )
}
