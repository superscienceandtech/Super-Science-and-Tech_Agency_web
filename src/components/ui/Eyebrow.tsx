import type { ReactNode } from 'react'

type EyebrowProps = {
  children: ReactNode
  pulse?: boolean
}

export function Eyebrow({ children, pulse = false }: EyebrowProps) {
  return (
    <p className="eyebrow">
      {pulse ? <span className="pulse" aria-hidden="true" /> : null}
      {children}
    </p>
  )
}
