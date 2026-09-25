import { Link } from 'react-router'
import type { Solution } from '../../content/types.ts'
import { Arrow } from '../ui/Arrow.tsx'

type SolutionCardProps = {
  solution: Solution
  index: number
}

export function SolutionCard({ solution, index }: SolutionCardProps) {
  return (
    <article className="solution-card">
      <span className="card-number">{String(index + 1).padStart(2, '0')}</span>
      <h3>
        <Link to={`/solutions/${solution.slug}`}>{solution.title}</Link>
      </h3>
      <p>{solution.summary}</p>
      <small>{solution.detail}</small>
      <Link to="/contact" aria-label={`Discuss ${solution.title}`}>
        Discuss this path <Arrow />
      </Link>
    </article>
  )
}
