import { PageMeta } from '../../components/seo/PageMeta.tsx'
import { Breadcrumb } from '../../components/ui/Breadcrumb.tsx'
import { SectionHeading } from '../../components/ui/SectionHeading.tsx'
import { TextLink } from '../../components/ui/TextLink.tsx'
import { workSection } from '../../content/site.ts'

export function WorkPage() {
  return (
    <>
      <PageMeta path="/work" />
      <Breadcrumb items={[{ label: 'Home', to: '/' }, { label: 'Work' }]} />
      <section className="section-pad work-section">
        <SectionHeading
          headingLevel="h1"
          eyebrow={workSection.eyebrow}
          title={
            <>
              {workSection.title}
              <br />
              <span>{workSection.titleAccent}</span>
            </>
          }
          lede={workSection.lede}
        />
        <div className="work-feature">
          <div className="work-index">{workSection.index}</div>
          <div>
            <p className="work-kicker">{workSection.kicker}</p>
            <h2>
              Technology that earns
              <br />
              its place in the world.
            </h2>
            <p className="work-note">{workSection.note}</p>
            <TextLink href={workSection.href} withArrow>
              {workSection.cta}
            </TextLink>
          </div>
          <div className="work-graphic" aria-hidden="true">
            <span>01</span>
            <span>10</span>
            <span>11</span>
            <span>01</span>
            <b>+</b>
          </div>
        </div>
      </section>
    </>
  )
}
