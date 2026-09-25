import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { Link } from 'react-router'
import { isInternalPath } from '../../lib/links.ts'
import { Arrow } from './Arrow.tsx'

type Shared = {
  children: ReactNode
  variant?: 'default' | 'light'
  withArrow?: boolean
}

type TextLinkAsAnchor = Shared & {
  href: string
  onClick?: () => void
}

type TextLinkAsButton = Shared &
  Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> & {
    href?: undefined
  }

export type TextLinkProps = TextLinkAsAnchor | TextLinkAsButton

export function TextLink({ children, variant = 'default', withArrow = false, ...props }: TextLinkProps) {
  const className = variant === 'light' ? 'text-link light' : 'text-link'
  const content = (
    <>
      {children}
      {withArrow ? <Arrow /> : null}
    </>
  )

  if ('href' in props && props.href) {
    if (isInternalPath(props.href)) {
      return (
        <Link className={className} to={props.href} onClick={props.onClick}>
          {content}
        </Link>
      )
    }
    return (
      <a className={className} href={props.href} onClick={props.onClick}>
        {content}
      </a>
    )
  }

  const buttonProps = props as TextLinkAsButton
  return (
    <button className={className} type={buttonProps.type ?? 'button'} {...buttonProps}>
      {content}
    </button>
  )
}
