import { Link } from 'react-router'
import { footerColumns } from '../../content/navigation.ts'
import { footer } from '../../content/site.ts'
import { isInternalPath } from '../../lib/links.ts'

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="footer-brand">
        <span className="mark" aria-hidden="true">S</span>
        <p>
          Super Science
          <br />
          and Tech
        </p>
      </div>
      <div className="footer-links">
        {footerColumns.map((column) => (
          <div key={column.id}>
            <span>{column.title}</span>
            {column.links.map((link) => {
              const label =
                link.id === 'top' ? (
                  <>
                    {link.label} <span aria-hidden="true">^</span>
                  </>
                ) : (
                  link.label
                )
              if (isInternalPath(link.href)) {
                return (
                  <Link key={link.id} to={link.href}>
                    {label}
                  </Link>
                )
              }
              return (
                <a key={link.id} href={link.href}>
                  {label}
                </a>
              )
            })}
          </div>
        ))}
      </div>
      <p className="copyright">
        {footer.copyright}
        <br />
        {footer.tagline}
      </p>
    </footer>
  )
}
