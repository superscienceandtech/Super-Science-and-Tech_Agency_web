import { PageMeta } from '../../components/seo/PageMeta.tsx'
import { Breadcrumb } from '../../components/ui/Breadcrumb.tsx'
import { SectionHeading } from '../../components/ui/SectionHeading.tsx'
import { productSection, productStates } from '../../content/products.ts'

export function ProductsPage() {
  return (
    <>
      <PageMeta path="/products" />
      <Breadcrumb items={[{ label: 'Home', to: '/' }, { label: 'Products' }]} />
      <section className="section-pad products-section">
        <SectionHeading
          headingLevel="h1"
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
              <h2>{state.title}</h2>
              <p>{state.summary}</p>
            </article>
          ))}
        </div>
      </section>
    </>
  )
}
