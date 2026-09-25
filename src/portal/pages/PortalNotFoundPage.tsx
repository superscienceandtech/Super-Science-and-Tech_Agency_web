import { Link } from 'react-router'
import { PageMeta } from '../../components/seo/PageMeta.tsx'

export function PortalNotFoundPage() {
  return (
    <section className="portal-page">
      <PageMeta path="/portal/not-found" />
      <p className="portal-kicker">404</p>
      <h1>This portal page was not found</h1>
      <p className="portal-lede">That address is not part of the client workspace.</p>
      <p>
        <Link to="/portal">Back to dashboard</Link>
      </p>
    </section>
  )
}
