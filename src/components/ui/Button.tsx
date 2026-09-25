import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { Arrow } from './Arrow.tsx'

type ButtonVariant = 'primary' | 'small' | 'light'

type Shared = {
  children: ReactNode
  variant?: ButtonVariant
  withArrow?: boolean
}

type ButtonAsButton = Shared &
  Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> & {
    href?: undefined
  }

type ButtonAsLink = Shared & {
  href: string
  type?: never
  disabled?: never
  onClick?: never
}

export type ButtonProps = ButtonAsButton | ButtonAsLink

function classNameFor(variant: ButtonVariant) {
  const classes = ['button']
  if (variant === 'small') classes.push('button-small')
  if (variant === 'light') classes.push('button-light')
  return classes.join(' ')
}

export function Button({ children, variant = 'primary', withArrow = false, ...props }: ButtonProps) {
  const content = (
    <>
      {children}
      {withArrow ? <Arrow /> : null}
    </>
  )

  if ('href' in props && props.href) {
    const { href } = props
    return (
      <a className={classNameFor(variant)} href={href}>
        {content}
      </a>
    )
  }

  const buttonProps = props as ButtonAsButton
  return (
    <button className={classNameFor(variant)} type={buttonProps.type ?? 'button'} {...buttonProps}>
      {content}
    </button>
  )
}
