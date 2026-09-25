import type { ReactNode } from 'react'
import { Eyebrow } from './Eyebrow.tsx'

type SectionHeadingProps = {
  eyebrow: string
  title: ReactNode
  lede?: string
  headingLevel?: 'h1' | 'h2'
}

export function SectionHeading({ eyebrow, title, lede, headingLevel = 'h2' }: SectionHeadingProps) {
  const Heading = headingLevel
  return (
    <div className="section-heading">
      <div>
        <Eyebrow>{eyebrow}</Eyebrow>
        <Heading>{title}</Heading>
      </div>
      {lede ? <p className="section-lede">{lede}</p> : null}
    </div>
  )
}
