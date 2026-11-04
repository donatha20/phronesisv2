import type { IconName } from '../components/Icon'

export type Role = 'mentee' | 'mentor' | 'curator' | 'administrator'
export type Tab = 'today' | 'devotion' | 'progress' | 'manage' | 'growth' | 'prayers' | 'sessions' | 'notifications' | 'administration' | 'mentorship' | 'profile' | 'settings' | 'library' | 'media' | 'security'

/** A sub-page listed beneath its destination in the sidebar while that destination is open. */
export type NavSection = { key: Tab; label: string }
/**
 * `mobile` marks the destinations shown directly in the phone bottom bar; the rest go under "More".
 * `group` places secondary destinations under a labelled heading at the bottom of the sidebar.
 * Notifications, Profile and Settings are not listed: the header bell and account menu reach them.
 */
export type NavItem = { key: Tab; label: string; shortLabel?: string; icon: IconName; mobile?: boolean; sections?: NavSection[]; group?: 'personal' | 'member' }

const resources: NavSection[] = [{ key: 'media', label: 'Media Hub' }, { key: 'library', label: 'Library' }]

const navigation: Record<Role, NavItem[]> = {
  mentee: [
    { key: 'today', label: 'Dashboard', shortLabel: 'Home', icon: 'home', mobile: true },
    { key: 'devotion', label: 'Devotionals', icon: 'book', sections: [{ key: 'devotion', label: 'Readings' }, { key: 'progress', label: 'My progress' }] },
    { key: 'growth', label: 'Life Spheres', shortLabel: 'Spheres', icon: 'layers', mobile: true },
    { key: 'prayers', label: 'Prayer Vault', shortLabel: 'Prayer', icon: 'heart', mobile: true },
    { key: 'sessions', label: 'Mentorship', shortLabel: 'Sessions', icon: 'users', mobile: true, sections: [{ key: 'sessions', label: 'Sessions' }, { key: 'mentorship', label: 'My mentor' }] },
    { key: 'media', label: 'Resources', icon: 'library', sections: resources },
  ],
  mentor: [
    { key: 'today', label: 'Dashboard', shortLabel: 'Home', icon: 'home', mobile: true },
    { key: 'growth', label: 'My Mentees', shortLabel: 'Mentees', icon: 'users', mobile: true, sections: [{ key: 'growth', label: 'Mentees' }, { key: 'mentorship', label: 'Requests & profile' }] },
    { key: 'sessions', label: 'Sessions', icon: 'calendar', mobile: true },
    { key: 'prayers', label: 'Prayer Vault', shortLabel: 'Prayer', icon: 'heart', mobile: true },
    { key: 'devotion', label: 'Devotionals', icon: 'book', sections: [{ key: 'devotion', label: 'Readings' }, { key: 'progress', label: 'Reading progress' }, { key: 'manage', label: 'Write' }] },
    { key: 'media', label: 'Resources', icon: 'library', sections: resources },
  ],
  curator: [
    { key: 'today', label: 'Dashboard', shortLabel: 'Home', icon: 'home', mobile: true },
    { key: 'manage', label: 'Curator Studio', shortLabel: 'Studio', icon: 'edit', mobile: true },
    { key: 'media', label: 'Resources', icon: 'library', mobile: true, sections: resources },
    { key: 'devotion', label: 'Devotionals', icon: 'book', group: 'personal', sections: [{ key: 'devotion', label: 'Readings' }, { key: 'progress', label: 'Reading progress' }] },
    { key: 'prayers', label: 'Prayer Vault', icon: 'heart', group: 'personal' },
  ],
  administrator: [
    { key: 'today', label: 'Dashboard', shortLabel: 'Home', icon: 'home', mobile: true },
    { key: 'administration', label: 'Users & Roles', shortLabel: 'Users', icon: 'shield', mobile: true },
    { key: 'mentorship', label: 'Mentor Verification', icon: 'users' },
    { key: 'growth', label: 'Assignments', shortLabel: 'Assign', icon: 'link', mobile: true },
    { key: 'manage', label: 'Content Moderation', shortLabel: 'Review', icon: 'check', mobile: true },
    { key: 'security', label: 'Security & Audit', icon: 'lock' },
    { key: 'devotion', label: 'Devotionals', icon: 'book', group: 'member', sections: [{ key: 'devotion', label: 'Readings' }, { key: 'progress', label: 'Reading progress' }] },
    { key: 'media', label: 'Resources', icon: 'library', group: 'member', sections: resources },
    { key: 'prayers', label: 'Prayer Vault', icon: 'heart', group: 'member' },
  ],
}

export const groupLabels: Record<NonNullable<NavItem['group']>, string> = { personal: 'Personal', member: 'Member view' }

export const roleLabels: Record<Role, string> = { mentee: 'Mentee', mentor: 'Mentor', curator: 'Curator', administrator: 'Administrator' }

export function navigationFor(role: Role) {
  return navigation[role]
}

/** The destination that owns a page, so its sidebar item stays highlighted on every one of its tabs. */
export function navItemFor(role: Role, tab: Tab) {
  return navigation[role].find((item) => item.key === tab || item.sections?.some((section) => section.key === tab))
}
