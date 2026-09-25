import { Link } from 'react-router'
import { industries } from '../../content/industries.ts'

export function IndustryList() {
  return (
    <div className="industry-list">
      {industries.map((industry, index) => (
        <Link to="/contact" key={industry.id}>
          <span>{String(index + 1).padStart(2, '0')}</span>
          {industry.title}
          <b aria-hidden="true">{'->'}</b>
        </Link>
      ))}
    </div>
  )
}
