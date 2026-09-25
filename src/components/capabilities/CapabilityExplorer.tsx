import { useState } from 'react'
import { capabilities, capabilitySection } from '../../content/capabilities.ts'
import { Legend } from '../ui/Legend.tsx'
import { SectionHeading } from '../ui/SectionHeading.tsx'
import { CapabilityRow } from './CapabilityRow.tsx'

export function CapabilityExplorer() {
  const [expandedCapability, setExpandedCapability] = useState('01')

  return (
    <section className="dark-band" id={capabilitySection.id}>
      <div className="section-pad capability-explorer">
        <SectionHeading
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
