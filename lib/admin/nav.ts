/**
 * The admin's sections and their tabs, in sidebar order. Each tab is its own
 * route, so the sidebar, the tab bar and a pasted link all land on the same page.
 */

import type { ComponentType, SVGProps } from 'react'
import {
    ChartBarIcon,
    ClockIcon,
    FilmIcon,
    ServerIcon,
    Squares2X2Icon,
    UsersIcon,
} from '@heroicons/react/24/outline'

export type AdminTab = { href: string; label: string }

export type AdminSection = {
    id: string
    href: string
    label: string
    icon: ComponentType<SVGProps<SVGSVGElement>>
    tabs?: AdminTab[]
}

export const ADMIN_SECTIONS: AdminSection[] = [
    { id: 'overview', href: '/admin', label: 'Overview', icon: Squares2X2Icon },
    { id: 'users', href: '/admin/users', label: 'Users', icon: UsersIcon },
    {
        id: 'activity',
        href: '/admin/activity',
        label: 'Activity',
        icon: ChartBarIcon,
        tabs: [
            { href: '/admin/activity', label: 'Logins' },
            { href: '/admin/activity/views', label: 'Page views' },
            { href: '/admin/activity/signups', label: 'Signups' },
        ],
    },
    {
        id: 'content',
        href: '/admin/content',
        label: 'Content and Rankings',
        icon: FilmIcon,
    },
    { id: 'jobs', href: '/admin/jobs', label: 'Jobs', icon: ClockIcon },
    {
        id: 'system',
        href: '/admin/system',
        label: 'System',
        icon: ServerIcon,
        tabs: [
            { href: '/admin/system', label: 'Audit log' },
            { href: '/admin/system/email', label: 'Email' },
            { href: '/admin/system/config', label: 'Config' },
        ],
    },
]

/** The section a path belongs to (the longest matching href wins). */
export function sectionFor(pathname: string): AdminSection {
    return (
        [...ADMIN_SECTIONS]
            .sort((a, b) => b.href.length - a.href.length)
            .find((s) => pathname === s.href || pathname.startsWith(`${s.href}/`)) ??
        ADMIN_SECTIONS[0]
    )
}

/** Whether a tab is the current page (exact match: the first tab is the section's own path). */
export function isTabActive(pathname: string, tab: AdminTab): boolean {
    return pathname === tab.href
}
