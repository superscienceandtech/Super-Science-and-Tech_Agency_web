import { Link } from 'react-router'
import { PageMeta } from '../../components/seo/PageMeta.tsx'

export function StaffNotFoundPage() {
  return (
    <section className="staff-page">
      <PageMeta path="/staff/404" />
      <p className="staff-kicker">404</p>
      <h1>This staff page was not found</h1>
      <p>That address is not part of the operations workspace.</p>
      <Link to="/staff">Back to dashboard</Link>
    </section>
  )
}
