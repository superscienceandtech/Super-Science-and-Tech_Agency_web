import { PageMeta } from '../../components/seo/PageMeta.tsx'
import { Breadcrumb } from '../../components/ui/Breadcrumb.tsx'
import { Eyebrow } from '../../components/ui/Eyebrow.tsx'
import { technologySection } from '../../content/site.ts'

export function TechnologyPage() {
  return (
    <>
      <PageMeta path="/technology" />
      <Breadcrumb items={[{ label: 'Home', to: '/' }, { label: 'Technology' }]} />
      <section className="technology-strip">
        <div className="section-pad">
          <Eyebrow>{technologySection.eyebrow}</Eyebrow>
          <h1 className="page-kicker-title">Technology ecosystem</h1>
          <div className="technology-line">
            {technologySection.items.map((item) => (
              <span key={item}>{item}</span>
            ))}
          </div>
        </div>
      </section>
    </>
  )
}
