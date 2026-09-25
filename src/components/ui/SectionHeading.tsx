import type { ReactNode } from 'react'
import { Eyebrow } from './Eyebrow.tsx'

type SectionHeadingProps = {
  eyebrow: string
  title: ReactNode
  lede?: string
}

export function SectionHeading({ eyebrow, title, lede }: SectionHeadingProps) {
  return (
    <div className="section-heading">
      <div>
        <Eyebrow>{eyebrow}</Eyebrow>
        <h2>{title}</h2>
      </div>
      {lede ? <p className="section-lede">{lede}</p> : null}
    </div>
  )
}
