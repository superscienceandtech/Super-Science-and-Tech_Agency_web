import { Link, useParams } from 'react-router'
import { useStartProject } from '../../components/intake/useStartProject.ts'
import { PageMeta } from '../../components/seo/PageMeta.tsx'
import { Breadcrumb } from '../../components/ui/Breadcrumb.tsx'
import { Button } from '../../components/ui/Button.tsx'
import { Eyebrow } from '../../components/ui/Eyebrow.tsx'
import { capabilitiesFor, industriesRelatedToCapabilities, solutionsRelatedTo } from '../../lib/relations.ts'
import { getSolutionBySlug } from '../../lib/seo.ts'
import { NotFoundPage } from '../NotFound/NotFoundPage.tsx'

export function SolutionDetailPage() {
  const { slug } = useParams()
  const solution = getSolutionBySlug(slug)
  const onStartProject = useStartProject()

  if (!solution) return <NotFoundPage />

  const relatedCapabilities = capabilitiesFor(solution.relatedCapabilities)
  const relatedIndustries = industriesRelatedToCapabilities(solution.relatedCapabilities)
  const relatedSolutions = solutionsRelatedTo(solution)

  return (
    <>
      <PageMeta path={`/solutions/${solution.slug}`} />
      <Breadcrumb
        items={[
          { label: 'Home', to: '/' },
          { label: 'Solutions', to: '/solutions' },
          { label: solution.title },
        ]}
      />
      <article className="section-pad detail-page">
        <Eyebrow>Solution</Eyebrow>
        <h1>{solution.title}</h1>
        <p className="detail-summary">{solution.summary}</p>
        <p className="detail-note">{solution.detail}</p>

        {relatedCapabilities.length > 0 && (
          <section className="detail-relations">
            <h2>Related capabilities</h2>
            <ul className="relation-list">
              {relatedCapabilities.map((item) => (
                <li key={item.id}>
                  <Link to={`/capabilities/${item.slug}`}>{item.title}</Link>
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

        <Button onClick={onStartProject} withArrow>
          Start a project
        </Button>
      </article>
    </>
  )
}
