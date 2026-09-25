export const DELIVERY_MODES = ['commercial', 'engineering', 'research', 'experimental'] as const

/** How a capability is offered — categories, not a ranking. */
export type DeliveryMode = (typeof DELIVERY_MODES)[number]

export type DeliveryModeMeta = {
  id: DeliveryMode
  label: 'Commercial' | 'Engineering' | 'Research' | 'Experimental'
  description: string
}

export type ContentEntity = {
  id: string
  slug: string
  title: string
  summary: string
}

export type Capability = ContentEntity & {
  number: string
  mode: DeliveryMode
  items: string[]
}

export type Solution = ContentEntity & {
  detail: string
  relatedCapabilities: string[]
}

export type Industry = ContentEntity & {
  relatedCapabilities: string[]
}

export type ProcessStep = ContentEntity & {
  number: string
}

export type ResearchMode = ContentEntity

export type ProductState = ContentEntity & {
  kicker: string
}

export type NavLink = {
  id: string
  label: string
  href: string
}

export type MegaPanelId = 'solutions' | 'capabilities'

export type MegaPanel = {
  id: MegaPanelId
  label: string
  kicker: string
  title: string
  text: string
  href: string
}

export type FooterColumn = {
  id: string
  title: string
  links: NavLink[]
}

export type SectionCopy = {
  id: string
  eyebrow: string
  title: string
  titleAccent?: string
  lede?: string
}
