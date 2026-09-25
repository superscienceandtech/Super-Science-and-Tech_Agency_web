import { PageMeta } from '../../components/seo/PageMeta.tsx'
import { Breadcrumb } from '../../components/ui/Breadcrumb.tsx'
import { Button } from '../../components/ui/Button.tsx'
import { Eyebrow } from '../../components/ui/Eyebrow.tsx'
import { researchBand, researchModes, researchSection } from '../../content/research.ts'
import { contactSection } from '../../content/site.ts'

export function ResearchPage() {
  return (
    <>
      <PageMeta path="/research" />
      <Breadcrumb items={[{ label: 'Home', to: '/' }, { label: 'Research' }]} />
      <section className="research-band">
        <div className="section-pad research-content">
          <div>
            <Eyebrow>{researchBand.eyebrow}</Eyebrow>
            <h1>
              {researchBand.title}
              <br />
              <em>{researchBand.titleAccent}</em>
            </h1>
          </div>
          <div>
            <p>{researchBand.body}</p>
            <div className="research-framework">
              <strong>{researchBand.moduleLabel}</strong>
              <span>{researchBand.moduleText}</span>
            </div>
            <Button href="/contact" variant="light" withArrow>
              {contactSection.cta}
            </Button>
          </div>
        </div>
      </section>
      <section className="section-pad research-detail">
        <div className="research-columns">
          <div>
            <Eyebrow>{researchSection.eyebrow}</Eyebrow>
            <h2>
              {researchSection.title}
              <br />
              <span>{researchSection.titleAccent}</span>
            </h2>
          </div>
          <div className="research-modes">
            {researchModes.map((mode) => (
              <article key={mode.id}>
                <h3>{mode.title}</h3>
                <p>{mode.summary}</p>
              </article>
            ))}
          </div>
        </div>
      </section>
    </>
  )
}
