/** Grey placeholder shapes in the layout of the content that is loading; the label is read to screen readers. */
export function LoadingCard({ label, rows = 3, className = '' }: { label: string; rows?: number; className?: string }) {
  return <div className={`skeleton-card ${className}`} aria-live="polite" aria-busy="true">
    <span className="sr-only">{label}</span>
    <span aria-hidden="true" className="skeleton-line w-2/5" />
    {Array.from({ length: rows }, (_, index) => <span key={index} aria-hidden="true" className="skeleton-row"><span className="skeleton-dot" /><span className="grid flex-1 gap-2"><span className="skeleton-line w-3/4" /><span className="skeleton-line w-1/2" /></span></span>)}
  </div>
}
