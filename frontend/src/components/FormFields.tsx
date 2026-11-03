import type { InputHTMLAttributes, TextareaHTMLAttributes } from 'react'

type FieldCopy = {
  id: string
  label: string
  hint?: string
  error?: string
}

type TextFieldProps = FieldCopy & Omit<InputHTMLAttributes<HTMLInputElement>, 'id'>
type TextAreaFieldProps = FieldCopy & Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'id'>

function FieldMessage({ id, hint, error }: Pick<FieldCopy, 'id' | 'hint' | 'error'>) {
  return (
    <>
      {hint && !error && <p id={`${id}-hint`} className="text-sm text-muted">{hint}</p>}
      {error && <p id={`${id}-error`} className="text-sm font-medium text-red-800">{error}</p>}
    </>
  )
}

function describedBy(id: string, hint?: string, error?: string) {
  return [hint && !error ? `${id}-hint` : undefined, error ? `${id}-error` : undefined].filter(Boolean).join(' ') || undefined
}

const controlClassName = 'min-h-12 w-full rounded-xl border border-muted bg-white px-4 py-2.5 text-ink shadow-sm placeholder:text-muted/70 focus:border-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink aria-[invalid=true]:border-red-800'

export function TextField({ id, label, hint, error, className = '', required = false, ...props }: TextFieldProps) {
  return (
    <div className="grid gap-2">
      <div className="flex items-baseline justify-between gap-2"><label className="text-sm font-medium text-ink" htmlFor={id}>{label}</label><span aria-hidden="true" className="shrink-0 text-xs font-normal text-muted">{required ? 'Required' : 'Optional'}</span></div>
      <input
        id={id}
        className={`${controlClassName} ${className}`}
        required={required}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(id, hint, error)}
        {...props}
      />
      <FieldMessage id={id} hint={hint} error={error} />
    </div>
  )
}

export function TextAreaField({ id, label, hint, error, className = '', rows = 4, required = false, ...props }: TextAreaFieldProps) {
  return (
    <div className="grid gap-2">
      <div className="flex items-baseline justify-between gap-2"><label className="text-sm font-medium text-ink" htmlFor={id}>{label}</label><span aria-hidden="true" className="shrink-0 text-xs font-normal text-muted">{required ? 'Required' : 'Optional'}</span></div>
      <textarea
        id={id}
        rows={rows}
        className={`${controlClassName} min-h-28 resize-y ${className}`}
        required={required}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(id, hint, error)}
        {...props}
      />
      <FieldMessage id={id} hint={hint} error={error} />
    </div>
  )
}
