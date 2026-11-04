import type { ButtonHTMLAttributes, ReactNode } from 'react'

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { children: ReactNode }

type ButtonVariant = 'primary' | 'secondary' | 'tertiary' | 'destructive'
type VariantProps = { variant?: ButtonVariant }

const variants: Record<ButtonVariant, string> = {
  primary: 'border-brand bg-brand text-white hover:bg-brand-bright',
  secondary: 'border-brand/20 bg-white text-brand hover:bg-brand-soft',
  tertiary: 'border-transparent bg-transparent text-ink hover:bg-canvas',
  destructive: 'border-red-900 bg-red-800 text-white hover:bg-red-900 disabled:bg-red-100 disabled:text-red-900',
}

export function Button({ children, className = '', type = 'button', variant = 'primary', ...props }: ButtonProps & VariantProps) {
  return (
    <button
      className={`inline-flex min-h-12 items-center justify-center rounded-xl border px-5 py-3 font-semibold shadow-sm transition hover:shadow-md active:scale-[.98] duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:cursor-not-allowed disabled:shadow-none ${variants[variant]} ${variant === 'primary' ? 'disabled:bg-brand-soft disabled:text-brand' : ''} ${className}`}
      type={type}
      {...props}
    >
      {children}
    </button>
  )
}
