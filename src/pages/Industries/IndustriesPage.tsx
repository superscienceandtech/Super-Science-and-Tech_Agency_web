import { IndustryList } from '../../components/industries/IndustryList.tsx'
import { PageMeta } from '../../components/seo/PageMeta.tsx'
import { Breadcrumb } from '../../components/ui/Breadcrumb.tsx'
import { SectionHeading } from '../../components/ui/SectionHeading.tsx'
import { industrySection } from '../../content/industries.ts'

export function IndustriesPage() {
  return (
    <>
      <PageMeta path="/industries" />
      <Breadcrumb items={[{ label: 'Home', to: '/' }, { label: 'Industries' }]} />
      <section className="industries-band">
        <div className="section-pad">
          <SectionHeading
            headingLevel="h1"
            eyebrow={industrySection.eyebrow}
            title={
              <>
                {industrySection.title}
                <br />
                <span>{industrySection.titleAccent}</span>
              </>
            }
            lede={industrySection.lede}
          />
          <IndustryList />
        </div>
      </section>
    </>
  )
}
