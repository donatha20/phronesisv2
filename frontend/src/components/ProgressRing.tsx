import { m } from 'motion/react'
import { durations, easeOut } from '../lib/motion'

type ProgressRingProps = {
  value: number
  label: string
  size?: number
  stroke?: number
  className?: string
}

/** Circular percentage indicator; the ring color comes from `currentColor`. */
export function ProgressRing({ value, label, size = 64, stroke = 6, className = 'text-brand' }: ProgressRingProps) {
  const percent = Math.max(0, Math.min(100, Math.round(value)))
  const radius = (size - stroke) / 2
  const circumference = 2 * Math.PI * radius
  return <span role="img" aria-label={`${label}: ${percent}%`} className={`relative inline-grid shrink-0 place-items-center ${className}`} style={{ width: size, height: size }}>
    <svg aria-hidden="true" width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
      <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="var(--line)" strokeWidth={stroke} />
      <m.circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="currentColor" strokeWidth={stroke} strokeLinecap="round" strokeDasharray={circumference} initial={{ strokeDashoffset: circumference }} animate={{ strokeDashoffset: circumference * (1 - percent / 100) }} transition={{ duration: durations.ring, ease: easeOut, delay: 0.15 }} />
    </svg>
    <span aria-hidden="true" className="absolute text-ink" style={{ fontSize: size * 0.22, fontWeight: 700 }}>{percent}%</span>
  </span>
}
