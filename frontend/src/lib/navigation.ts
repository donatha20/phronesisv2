import type { IconName } from '../components/Icon'

export type Role = 'mentee' | 'mentor' | 'curator' | 'administrator'
export type Tab = 'today' | 'devotion' | 'progress' | 'manage' | 'growth' | 'prayers' | 'sessions' | 'notifications' | 'administration' | 'mentorship' | 'profile' | 'settings' | 'library' | 'media' | 'security'

/** `mobile` marks the destinations shown directly in the phone bottom bar; the rest go under "More". */
export type NavItem = { key: Tab; label: string; shortLabel?: string; icon: IconName; mobile?: boolean }

const navigation: Record<Role, NavItem[]> = {
  mentee: [
    { key: 'today', label: 'Dashboard', shortLabel: 'Home', icon: 'home', mobile: true },
    { key: 'devotion', label: 'Devotion', icon: 'book' },
    { key: 'growth', label: 'Life Spheres', shortLabel: 'Spheres', icon: 'layers', mobile: true },
    { key: 'prayers', label: 'Prayer Vault', shortLabel: 'Prayer', icon: 'heart', mobile: true },
    { key: 'mentorship', label: 'Mentorship', icon: 'users' },
    { key: 'sessions', label: 'Sessions', icon: 'calendar', mobile: true },
    { key: 'media', label: 'Media Hub', icon: 'video' },
    { key: 'library', label: 'Library', icon: 'library' },
    { key: 'progress', label: 'Progress', icon: 'chart' },
    { key: 'notifications', label: 'Notifications', icon: 'bell' },
    { key: 'profile', label: 'Profile', icon: 'user' },
    { key: 'settings', label: 'Settings', icon: 'shield' },
  ],
  mentor: [
    { key: 'today', label: 'Dashboard', shortLabel: 'Home', icon: 'home', mobile: true },
    { key: 'growth', label: 'Mentees', icon: 'users', mobile: true },
    { key: 'mentorship', label: 'Mentorship', icon: 'user' },
    { key: 'sessions', label: 'Sessions', icon: 'calendar', mobile: true },
    { key: 'prayers', label: 'Prayer', icon: 'heart', mobile: true },
    { key: 'devotion', label: 'Devotionals', icon: 'book' },
    { key: 'manage', label: 'Write Devotions', icon: 'edit' },
    { key: 'media', label: 'Media Hub', icon: 'video' },
    { key: 'library', label: 'Library', icon: 'library' },
    { key: 'progress', label: 'Reading Progress', icon: 'chart' },
    { key: 'notifications', label: 'Notifications', icon: 'bell' },
    { key: 'profile', label: 'Profile', icon: 'user' },
    { key: 'settings', label: 'Settings', icon: 'shield' },
  ],
  curator: [
    { key: 'today', label: 'Dashboard', shortLabel: 'Home', icon: 'home', mobile: true },
    { key: 'manage', label: 'Curator Studio', shortLabel: 'Studio', icon: 'edit', mobile: true },
    { key: 'devotion', label: 'Devotionals', icon: 'book', mobile: true },
    { key: 'media', label: 'Media Hub', icon: 'video' },
    { key: 'library', label: 'Library', icon: 'library' },
    { key: 'prayers', label: 'Prayer', icon: 'heart', mobile: true },
    { key: 'progress', label: 'Reading Progress', icon: 'chart' },
    { key: 'notifications', label: 'Notifications', icon: 'bell' },
    { key: 'profile', label: 'Profile', icon: 'user' },
    { key: 'settings', label: 'Settings', icon: 'shield' },
  ],
  administrator: [
    { key: 'today', label: 'Dashboard', shortLabel: 'Home', icon: 'home', mobile: true },
    { key: 'administration', label: 'Users & Roles', shortLabel: 'Users', icon: 'shield', mobile: true },
    { key: 'manage', label: 'Content Moderation', shortLabel: 'Review', icon: 'check', mobile: true },
    { key: 'growth', label: 'Assignments', shortLabel: 'Assign', icon: 'link', mobile: true },
    { key: 'mentorship', label: 'Mentor Verification', icon: 'users' },
    { key: 'security', label: 'Security & Audit', icon: 'lock' },
    { key: 'devotion', label: 'Devotionals', icon: 'book' },
    { key: 'media', label: 'Media Hub', icon: 'video' },
    { key: 'library', label: 'Library', icon: 'library' },
    { key: 'progress', label: 'Reading Progress', icon: 'chart' },
    { key: 'prayers', label: 'Prayer', icon: 'heart' },
    { key: 'notifications', label: 'Notifications', icon: 'bell' },
    { key: 'profile', label: 'Profile', icon: 'user' },
    { key: 'settings', label: 'Settings', icon: 'shield' },
  ],
}

export const roleLabels: Record<Role, string> = { mentee: 'Mentee', mentor: 'Mentor', curator: 'Curator', administrator: 'Administrator' }

export function navigationFor(role: Role) {
  return navigation[role]
}
