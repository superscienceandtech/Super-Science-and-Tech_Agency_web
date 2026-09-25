import { Link } from 'react-router'
import { PageMeta } from '../../components/seo/PageMeta.tsx'
import { Arrow } from '../../components/ui/Arrow.tsx'
import { Breadcrumb } from '../../components/ui/Breadcrumb.tsx'
import { SectionHeading } from '../../components/ui/SectionHeading.tsx'
import { processSection, processSteps } from '../../content/process.ts'
import { contactSection, statement } from '../../content/site.ts'

export function CompanyPage() {
  return (
    <>
      <PageMeta path="/company" />
      <Breadcrumb items={[{ label: 'Home', to: '/' }, { label: 'Company' }]} />
      <section className="statement-band">
        <p>
          <strong>{statement.bodyLead}</strong> {statement.body}
        </p>
        <Link to="/contact">
          {contactSection.cta} <Arrow />
        </Link>
      </section>
      <section className="section-pad process-section">
        <SectionHeading
          headingLevel="h1"
          eyebrow={processSection.eyebrow}
          title={
            <>
              {processSection.title}
              <br />
              <span>{processSection.titleAccent}</span>
            </>
          }
          lede={processSection.lede}
        />
        <div className="process-grid">
          {processSteps.map((step) => (
            <article key={step.id}>
              <span className="step-number">{step.number}</span>
              <h2>{step.title}</h2>
              <p>{step.summary}</p>
            </article>
          ))}
        </div>
      </section>
    </>
  )
}
