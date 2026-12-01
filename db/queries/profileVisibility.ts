/**
 * Who has a public profile. The single place that turns a stored visibility
 * into the "is this profile shown to visitors" decision, shared by the profile
 * page payload (lib/publicProfile.ts), the per-user list routes and the lists
 * that link an author's name to the profile.
 */

import { eq, inArray } from 'drizzle-orm'

import { db } from '@/db'
import { profiles } from '@/db/schema'
import { DEFAULT_PROFILE_VISIBILITY, type ProfileVisibility } from '@/types/profile'

/**
 * A stored visibility over the private default. A key counts only when it is
 * saved as a real boolean; anything else (missing, null, a string, a value
 * that is not an object) falls back to the default, which is off.
 */
export function resolveProfileVisibility(raw: unknown): ProfileVisibility {
    const saved = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {}
    const out = { ...DEFAULT_PROFILE_VISIBILITY }
    for (const key of Object.keys(out) as Array<keyof ProfileVisibility>) {
        if (typeof saved[key] === 'boolean') out[key] = saved[key] as boolean
    }
    return out
}

/** Whether the owner has the public profile switched on. */
export function isPublicProfileEnabled(visibility: ProfileVisibility): boolean {
    return visibility.enablePublicProfile === true
}

/**
 * Which of these user ids have a public profile, in one query. An account with
 * no profile row has none: its profile page shows "not available".
 */
export async function getPublicProfileUserIds(userIds: string[]): Promise<Set<string>> {
    const ids = [...new Set(userIds.filter(Boolean))]
    if (ids.length === 0) return new Set()

    const rows = await db
        .select({ userId: profiles.userId, visibility: profiles.visibility })
        .from(profiles)
        .where(inArray(profiles.userId, ids))

    return new Set(
        rows
            .filter((r) => isPublicProfileEnabled(resolveProfileVisibility(r.visibility)))
            .map((r) => r.userId)
    )
}

/** Add `authorProfilePublic` to each item, using one query for the whole list. */
export async function withAuthorProfilePublic<T extends { userId: string }>(
    items: T[]
): Promise<(T & { authorProfilePublic: boolean })[]> {
    const publicIds = await getPublicProfileUserIds(items.map((i) => i.userId))
    return items.map((item) => ({ ...item, authorProfilePublic: publicIds.has(item.userId) }))
}

/**
 * The visibility a visitor is held to for this user. An account with no profile
 * row has the private default.
 */
export async function getProfileVisibility(userId: string): Promise<ProfileVisibility> {
    const rows = await db
        .select({ visibility: profiles.visibility })
        .from(profiles)
        .where(eq(profiles.userId, userId))
        .limit(1)
    return resolveProfileVisibility(rows[0]?.visibility)
}

/**
 * Whether a visitor (not the owner, not an admin) may see one section of this
 * user's profile: the public profile is on and the section is switched on.
 */
export async function isProfileSectionPublic(
    userId: string,
    section: Exclude<keyof ProfileVisibility, 'enablePublicProfile'>
): Promise<boolean> {
    const visibility = await getProfileVisibility(userId)
    return isPublicProfileEnabled(visibility) && visibility[section] === true
}
