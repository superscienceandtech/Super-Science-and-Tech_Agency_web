import { useLocation } from 'react-router'
import { PageMeta } from '../../components/seo/PageMeta.tsx'
import { Button } from '../../components/ui/Button.tsx'
import { TextLink } from '../../components/ui/TextLink.tsx'

export function NotFoundPage() {
  const { pathname } = useLocation()

  return (
    <>
      <PageMeta path={pathname} />
      <section className="section-pad not-found-page">
        <p className="eyebrow">404</p>
        <h1>This page was not found.</h1>
        <p className="section-lede">
          That address is not part of the public site. Use one of the routes below, or return home.
        </p>
        <div className="not-found-actions">
          <Button href="/" withArrow>
            Back to home
          </Button>
          <TextLink href="/solutions" withArrow>
            Solutions
          </TextLink>
          <TextLink href="/capabilities" withArrow>
            Capabilities
          </TextLink>
          <TextLink href="/contact" withArrow>
            Contact
          </TextLink>
        </div>
      </section>
    </>
  )
}
