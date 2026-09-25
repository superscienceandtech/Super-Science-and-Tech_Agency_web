import type { ProductState, SectionCopy } from './types'

export const productSection: SectionCopy = {
  id: 'products',
  eyebrow: '07 / Products',
  title: 'Ready for what',
  titleAccent: 'comes next.',
  lede: 'The public product portfolio is intentionally empty until there are verified products to show. The information architecture is ready for current, experimental and future SaaS work.',
}

export const productStates: ProductState[] = [
  {
    id: 'current-products',
    slug: 'current-products',
    kicker: 'Current products',
    title: 'None published',
    summary: 'No public product claims are being made here yet.',
  },
  {
    id: 'experimental-products',
    slug: 'experimental-products',
    kicker: 'Experimental products',
    title: 'In preparation',
    summary: 'Research prototypes will appear with their context and limitations.',
  },
  {
    id: 'future-saas',
    slug: 'future-saas',
    kicker: 'Future SaaS',
    title: 'Open system',
    summary: 'A product foundation can connect to the agency and research practice over time.',
  },
]
