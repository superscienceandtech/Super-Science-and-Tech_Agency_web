import { footerColumns } from '../../content/navigation.ts'
import { footer } from '../../content/site.ts'

export function SiteFooter() {
  return (
    <footer className="site-footer" id="contact">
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
            {column.links.map((link) =>
              link.id === 'top' ? (
                <a key={link.id} href={link.href}>
                  {link.label} <span aria-hidden="true">^</span>
                </a>
              ) : (
                <a key={link.id} href={link.href}>
                  {link.label}
                </a>
              ),
            )}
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
