import { solutionSection, solutions } from '../../content/solutions.ts'
import { SectionHeading } from '../ui/SectionHeading.tsx'
import { SolutionCard } from './SolutionCard.tsx'

type SolutionGridProps = {
  headingLevel?: 'h1' | 'h2'
}

export function SolutionGrid({ headingLevel = 'h2' }: SolutionGridProps) {
  return (
    <section className="section-pad solve-section" id={headingLevel === 'h2' ? solutionSection.id : undefined}>
      <SectionHeading
        headingLevel={headingLevel}
        eyebrow={solutionSection.eyebrow}
        title={
          <>
            {solutionSection.title}
            <br />
            <span>{solutionSection.titleAccent}</span>
          </>
        }
        lede={solutionSection.lede}
      />
      <div className="solution-grid">
        {solutions.map((solution, index) => (
          <SolutionCard key={solution.id} solution={solution} index={index} />
        ))}
      </div>
    </section>
  )
}
