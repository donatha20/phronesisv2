import { Icon } from './Icon'

/**
 * The one way back from a detail view: an arrow and the name of the place you return to (like "‹ Life Spheres").
 * Put it at the top-left of the view, above the title.
 */
export function BackLink({ to, onClick }: { to: string; onClick: () => void }) {
  return <button type="button" className="back-link" aria-label={`Back to ${to}`} onClick={onClick}><Icon name="chevron-left" className="size-5" /><span>{to}</span></button>
}
