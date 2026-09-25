import type { FooterColumn, MegaPanel, NavLink } from './types'

export const primaryNav: NavLink[] = [
  { id: 'industries', label: 'Industries', href: '/industries' },
  { id: 'work', label: 'Work', href: '/work' },
  { id: 'research', label: 'Research', href: '/research' },
  { id: 'products', label: 'Products', href: '/products' },
  { id: 'technology', label: 'Technology', href: '/technology' },
  { id: 'company', label: 'Company', href: '/company' },
]

export const megaPanels: MegaPanel[] = [
  {
    id: 'solutions',
    label: 'Solutions',
    kicker: 'Problem-oriented paths',
    title: 'Start with the problem.',
    text: 'A useful first route into the agency, shaped around outcomes rather than a list of technologies.',
    href: '/solutions',
  },
  {
    id: 'capabilities',
    label: 'Capabilities',
    kicker: 'Engineering domains',
    title: 'Build with the right disciplines.',
    text: 'Explore the capability system by domain, delivery mode and technical context.',
    href: '/capabilities',
  },
]

export const footerColumns: FooterColumn[] = [
  {
    id: 'explore',
    title: 'Explore',
    links: [
      { id: 'solutions', label: 'Solutions', href: '/solutions' },
      { id: 'capabilities', label: 'Capabilities', href: '/capabilities' },
      { id: 'work', label: 'Work', href: '/work' },
      { id: 'research', label: 'Research', href: '/research' },
    ],
  },
  {
    id: 'connect',
    title: 'Connect',
    links: [
      { id: 'email', label: 'hello@superscience.tech', href: 'mailto:hello@superscience.tech' },
      { id: 'company', label: 'Company', href: '/company' },
      { id: 'contact', label: 'Contact', href: '/contact' },
      { id: 'top', label: 'Back to top', href: '#top' },
    ],
  },
]
