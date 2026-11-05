import { useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from 'react'
import { m } from 'motion/react'
import { pageEnter } from '../lib/motion'
import { Button } from './Button'

export type FormStep = { title: string; content: ReactNode }

type StepFormProps = {
  /** Creating something new: one step at a time. Editing: every section visible, with links to jump to each. */
  stepped: boolean
  label: string
  steps: FormStep[]
  /** The form's own buttons (save, publish, cancel); shown on the last step when stepped. */
  footer: ReactNode
  /** Shown beside Back/Next on earlier steps, so people can leave at any point. */
  onCancel?: () => void
}

const fields = (root: HTMLElement | null) => Array.from(root?.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>('input, select, textarea') ?? [])

/**
 * Splits a long form into named steps inside the caller's own <form>. Every step stays mounted (hidden when not
 * current) so values are never lost going back; Next checks the current step with the browser's own validation.
 */
export function StepForm({ stepped, label, steps, footer, onCancel }: StepFormProps) {
  const [current, setCurrent] = useState(0)
  const [reached, setReached] = useState(0)
  const panels = useRef<(HTMLFieldSetElement | null)[]>([])
  const last = current === steps.length - 1

  function next() {
    const invalid = fields(panels.current[current]).find((field) => !field.checkValidity())
    if (invalid) { invalid.reportValidity(); invalid.focus(); return }
    const step = Math.min(current + 1, steps.length - 1)
    setCurrent(step); setReached((value) => Math.max(value, step))
  }
  // Enter in a single-line field moves to the next step instead of submitting a half-filled form.
  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (!stepped || last || event.key !== 'Enter' || (event.target as HTMLElement).tagName !== 'INPUT') return
    event.preventDefault(); next()
  }
  // If the browser finds a problem in a step that is out of view when submitting, open that step.
  function onInvalidCapture(event: FormEvent<HTMLDivElement>) {
    if (!stepped) return
    const index = panels.current.findIndex((panel) => panel?.contains(event.target as Node))
    if (index >= 0 && index !== current) setCurrent(index)
  }

  if (!stepped) {
    return <div className="grid gap-4">
      <nav aria-label={`${label} sections`} className="step-jump">{steps.map((step, index) => <a key={step.title} href={`#form-section-${label.replace(/\W+/g, '-')}-${index}`}>{step.title}</a>)}</nav>
      {steps.map((step, index) => <fieldset key={step.title} id={`form-section-${label.replace(/\W+/g, '-')}-${index}`} className="step-section"><legend>{step.title}</legend>{step.content}</fieldset>)}
      {footer}
    </div>
  }
  return <div className="grid gap-4" onKeyDown={onKeyDown} onInvalidCapture={onInvalidCapture}>
    <div className="step-progress">
      <p className="text-sm font-semibold"><span className="text-muted">Step {current + 1} of {steps.length} · </span>{steps[current].title}</p>
      <ol aria-label={`${label} progress`}>{steps.map((step, index) => <li key={step.title}>
        <button type="button" aria-label={`Step ${index + 1}: ${step.title}`} aria-current={index === current ? 'step' : undefined} data-done={index !== current && index <= reached ? 'true' : undefined} disabled={index > reached} onClick={() => setCurrent(index)} />
      </li>)}</ol>
    </div>
    {steps.map((step, index) => <fieldset key={step.title} ref={(node) => { panels.current[index] = node }} hidden={index !== current} className="step-section">
      <legend className="sr-only">{step.title}</legend>
      {index === current ? <m.div className="grid gap-4" {...pageEnter}>{step.content}</m.div> : <div className="grid gap-4">{step.content}</div>}
    </fieldset>)}
    {last ? footer : null}
    <div className="step-nav">
      {current > 0 && <Button variant="secondary" onClick={() => setCurrent(current - 1)}>Back</Button>}
      {!last && onCancel && <Button variant="tertiary" onClick={onCancel}>Cancel</Button>}
      {!last && <Button className="ml-auto" onClick={next}>Next</Button>}
    </div>
  </div>
}
