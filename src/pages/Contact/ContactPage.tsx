import { useStartProject } from '../../components/intake/useStartProject.ts'
import { PageMeta } from '../../components/seo/PageMeta.tsx'
import { Breadcrumb } from '../../components/ui/Breadcrumb.tsx'
import { Button } from '../../components/ui/Button.tsx'
import { Eyebrow } from '../../components/ui/Eyebrow.tsx'
import { contactSection, site } from '../../content/site.ts'

export function ContactPage() {
  const onStartProject = useStartProject()

  return (
    <>
      <PageMeta path="/contact" />
      <Breadcrumb items={[{ label: 'Home', to: '/' }, { label: 'Contact' }]} />
      <section className="section-pad contact-section">
        <div className="contact-line">
          <div>
            <Eyebrow>{contactSection.eyebrow}</Eyebrow>
            <h1>
              {contactSection.title}
              <br />
              <span>{contactSection.titleAccent}</span>
            </h1>
            <p className="detail-note">
              <a href={`mailto:${site.email}`}>{site.email}</a>
            </p>
          </div>
          <Button onClick={onStartProject} withArrow>
            {contactSection.cta}
          </Button>
        </div>
      </section>
    </>
  )
}
