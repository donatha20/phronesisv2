import type { ReactNode } from 'react'

type MobileDashboardLayoutProps = {
  header: ReactNode
  children: ReactNode
}

/** Shared role dashboard header and content surface across dashboard viewports. */
export function MobileDashboardLayout({ header, children }: MobileDashboardLayoutProps) {
  return <div className="mobile-dashboard-shell">
    <header className="mobile-dashboard-header">{header}</header>
    <div className="mobile-dashboard-surface"><div className="mobile-dashboard-surface-body">{children}</div></div>
  </div>
}
