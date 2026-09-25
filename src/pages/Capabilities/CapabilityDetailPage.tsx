import { Link, useParams } from 'react-router'
import { useStartProject } from '../../components/intake/useStartProject.ts'
import { PageMeta } from '../../components/seo/PageMeta.tsx'
import { Breadcrumb } from '../../components/ui/Breadcrumb.tsx'
import { Button } from '../../components/ui/Button.tsx'
import { Eyebrow } from '../../components/ui/Eyebrow.tsx'
import { StatusLabel } from '../../components/ui/StatusLabel.tsx'
import { deliveryModes } from '../../content/capabilities.ts'
import { industriesRelatedToCapabilities, solutionsRelatedToCapability } from '../../lib/relations.ts'
import { getCapabilityBySlug } from '../../lib/seo.ts'
import { NotFoundPage } from '../NotFound/NotFoundPage.tsx'

export function CapabilityDetailPage() {
  const { slug } = useParams()
  const capability = getCapabilityBySlug(slug)
  const onStartProject = useStartProject()

  if (!capability) return <NotFoundPage />

  const mode = deliveryModes.find((item) => item.id === capability.mode)
  const relatedSolutions = solutionsRelatedToCapability(capability.id)
  const relatedIndustries = industriesRelatedToCapabilities([capability.id])
  const researchContext = capability.mode === 'research' || capability.mode === 'experimental'

  return (
    <>
      <PageMeta path={`/capabilities/${capability.slug}`} />
      <Breadcrumb
        items={[
          { label: 'Home', to: '/' },
          { label: 'Capabilities', to: '/capabilities' },
          { label: capability.title },
        ]}
      />
      <article className="section-pad detail-page">
        <Eyebrow>Capability {capability.number}</Eyebrow>
        <h1>{capability.title}</h1>
        <p className="detail-summary">{capability.summary}</p>
        {mode && (
          <p className="detail-mode">
            <StatusLabel mode={capability.mode} /> {mode.description}
          </p>
        )}
        {researchContext && mode && (
          <p className="detail-note">
            {mode.label} here is a delivery mode — a category of how this area is offered, not a ranking.
          </p>
        )}
        <div className="capability-items">
          {capability.items.map((item) => (
            <span key={item}>{item}</span>
          ))}
        </div>

        {relatedSolutions.length > 0 && (
          <section className="detail-relations">
            <h2>Related solutions</h2>
            <ul className="relation-list">
              {relatedSolutions.map((item) => (
                <li key={item.id}>
                  <Link to={`/solutions/${item.slug}`}>{item.title}</Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        {relatedIndustries.length > 0 && (
          <section className="detail-relations">
            <h2>Related industries</h2>
            <ul className="relation-list">
              {relatedIndustries.map((item) => (
                <li key={item.id}>
                  <Link to="/industries">{item.title}</Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        <Button onClick={onStartProject} withArrow>
          Start a project
        </Button>
      </article>
    </>
  )
}
