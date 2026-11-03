import type { HTMLAttributes, ReactNode } from 'react'

type CardProps = HTMLAttributes<HTMLElement> & { children: ReactNode }

type CardVariant = 'surface' | 'muted' | 'plain' | 'featured'

const variants: Record<CardVariant, string> = {
  surface: 'rounded-card border border-ink/10 bg-white shadow-sm',
  muted: 'rounded-card border border-ink/5 bg-canvas shadow-none',
  plain: 'rounded-card border-0 bg-transparent shadow-none',
  featured: 'rounded-card border border-ink/10 border-t-[3px] border-t-brand bg-white shadow-sm sm:border-t sm:border-t-ink/10',
}

export function Card({ children, className = '', variant = 'surface', ...props }: CardProps & { variant?: CardVariant }) {
  return <article className={`${variants[variant]} ${className}`} {...props}>{children}</article>
}
