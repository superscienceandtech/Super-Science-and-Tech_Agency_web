import { solutionSection, solutions } from '../../content/solutions.ts'
import { SectionHeading } from '../ui/SectionHeading.tsx'
import { SolutionCard } from './SolutionCard.tsx'

export function SolutionGrid() {
  return (
    <section className="section-pad solve-section" id={solutionSection.id}>
      <SectionHeading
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
