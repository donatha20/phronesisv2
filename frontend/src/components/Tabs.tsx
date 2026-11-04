import { useRef, type KeyboardEvent } from 'react'
import { m } from 'motion/react'
import { slide } from '../lib/motion'

export type TabOption<T extends string> = { value: T; label: string }

type TabsProps<T extends string> = { label: string; options: TabOption<T>[]; value: T; onChange: (value: T) => void; idPrefix: string }

/** Segmented tabs with arrow-key movement and a highlight that slides to the chosen tab. Pair the panel with `tabPanelProps`. */
export function Tabs<T extends string>({ label, options, value, onChange, idPrefix }: TabsProps<T>) {
  const refs = useRef<(HTMLButtonElement | null)[]>([])
  function onKeyDown(event: KeyboardEvent, index: number) {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0
    if (!step && event.key !== 'Home' && event.key !== 'End') return
    event.preventDefault()
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? options.length - 1 : (index + step + options.length) % options.length
    onChange(options[next].value)
    refs.current[next]?.focus()
  }
  return <div role="tablist" aria-label={label} className="tabs">
    {options.map((option, index) => <button key={option.value} ref={(node) => { refs.current[index] = node }} role="tab" id={`${idPrefix}-tab-${option.value}`} aria-controls={`${idPrefix}-panel`} aria-selected={value === option.value} tabIndex={value === option.value ? 0 : -1} onKeyDown={(event) => onKeyDown(event, index)} onClick={() => onChange(option.value)}>
      {value === option.value && <m.span layoutId={`${idPrefix}-tab-pill`} className="nav-pill" transition={slide} aria-hidden="true" />}
      {option.label}
    </button>)}
  </div>
}

export function tabPanelProps(idPrefix: string, value: string) {
  return { role: 'tabpanel', id: `${idPrefix}-panel`, 'aria-labelledby': `${idPrefix}-tab-${value}`, tabIndex: 0 } as const
}
