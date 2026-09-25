import { CapabilityExplorer } from '../components/capabilities/CapabilityExplorer.tsx'
import { SolutionGrid } from '../components/solutions/SolutionGrid.tsx'
import type { StartProjectHandler } from '../components/types.ts'
import { Arrow } from '../components/ui/Arrow.tsx'
import { Button } from '../components/ui/Button.tsx'
import { Eyebrow } from '../components/ui/Eyebrow.tsx'
import { SectionHeading } from '../components/ui/SectionHeading.tsx'
import { TextLink } from '../components/ui/TextLink.tsx'
import { industries, industrySection } from '../content/industries.ts'
import { processSection, processSteps } from '../content/process.ts'
import { productSection, productStates } from '../content/products.ts'
import { researchBand, researchModes, researchSection } from '../content/research.ts'
import { contactSection, hero, statement, technologySection, workSection } from '../content/site.ts'

type HomePageProps = {
  onStartProject: StartProjectHandler
}

export function HomePage({ onStartProject }: HomePageProps) {
  return (
    <>
      <section className="hero-section section-pad">
        <div className="hero-copy">
          <Eyebrow pulse>
            {hero.eyebrowLead} <span className="slash" aria-hidden="true">/</span> {hero.eyebrowTrail}
          </Eyebrow>
          <h1>
            {hero.titleLead}
            <br />
            <em>{hero.titleAccent}</em> {hero.titleTrail}
          </h1>
          <p className="hero-intro">{hero.lede}</p>
          <div className="hero-actions">
            <Button onClick={onStartProject} withArrow>
              {hero.primaryCta}
            </Button>
            <TextLink href={hero.secondaryHref} withArrow>
              {hero.secondaryCta}
            </TextLink>
          </div>
        </div>
        <div className="hero-diagram" role="img" aria-label={hero.diagramLabel}>
          <div className="orbit orbit-one" />
          <div className="orbit orbit-two" />
          <div className="diagram-core">
            <span>{hero.diagramCoreKicker}</span>
            <strong>
              Systems
              <br />
              thinking
            </strong>
          </div>
          <div className="diagram-label label-top">{hero.diagramLabels[0]}</div>
          <div className="diagram-label label-right">{hero.diagramLabels[1]}</div>
          <div className="diagram-label label-bottom">{hero.diagramLabels[2]}</div>
          <div className="diagram-label label-left">{hero.diagramLabels[3]}</div>
        </div>
        <div className="hero-foot">
          <span>{hero.footParent}</span>
          <strong>{hero.footLine}</strong>
          <span>
            {hero.footScroll} <b aria-hidden="true">v</b>
          </span>
        </div>
      </section>

      <section className="statement-band">
        <p>
          <strong>{statement.bodyLead}</strong> {statement.body}
        </p>
        <a href={statement.href}>
          {statement.cta} <Arrow />
        </a>
      </section>

      <SolutionGrid />
      <CapabilityExplorer />

      <section className="section-pad work-section" id={workSection.id}>
        <SectionHeading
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
            <h3>
              Technology that earns
              <br />
              its place in the world.
            </h3>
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

      <section className="section-pad process-section" id={processSection.id}>
        <SectionHeading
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
              <h3>{step.title}</h3>
              <p>{step.summary}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="research-band" id={researchBand.id}>
        <div className="section-pad research-content">
          <div>
            <Eyebrow>{researchBand.eyebrow}</Eyebrow>
            <h2>
              {researchBand.title}
              <br />
              <em>{researchBand.titleAccent}</em>
            </h2>
          </div>
          <div>
            <p>{researchBand.body}</p>
            <div className="research-framework">
              <strong>{researchBand.moduleLabel}</strong>
              <span>{researchBand.moduleText}</span>
            </div>
            <Button href={researchBand.href} variant="light" withArrow>
              {researchBand.cta}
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

      <section className="industries-band" id={industrySection.id}>
        <div className="section-pad">
          <SectionHeading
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
          <div className="industry-list">
            {industries.map((industry, index) => (
              <a href="#contact" key={industry.id}>
                <span>{String(index + 1).padStart(2, '0')}</span>
                {industry.title}
                <b aria-hidden="true">{'->'}</b>
              </a>
            ))}
          </div>
        </div>
      </section>

      <section className="section-pad products-section" id={productSection.id}>
        <SectionHeading
          eyebrow={productSection.eyebrow}
          title={
            <>
              {productSection.title}
              <br />
              <span>{productSection.titleAccent}</span>
            </>
          }
          lede={productSection.lede}
        />
        <div className="product-states">
          {productStates.map((state) => (
            <article key={state.id}>
              <p className="state-kicker">{state.kicker}</p>
              <h3>{state.title}</h3>
              <p>{state.summary}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="technology-strip" id={technologySection.id}>
        <div className="section-pad">
          <Eyebrow>{technologySection.eyebrow}</Eyebrow>
          <div className="technology-line">
            {technologySection.items.map((item) => (
              <span key={item}>{item}</span>
            ))}
          </div>
        </div>
      </section>

      <section className="section-pad contact-section" id={contactSection.id}>
        <div className="contact-line">
          <div>
            <Eyebrow>{contactSection.eyebrow}</Eyebrow>
            <h2>
              {contactSection.title}
              <br />
              <span>{contactSection.titleAccent}</span>
            </h2>
          </div>
          <Button onClick={onStartProject} withArrow>
            {contactSection.cta}
          </Button>
        </div>
      </section>
    </>
  )
}
