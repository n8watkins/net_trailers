/** Shared input cleaning for forum posts and polls. */

import type { ForumCategory } from '@/types/forum'

export const MAX_TAGS = 5
export const MAX_TAG_LENGTH = 30

/** Only string tags, trimmed, non-empty, each capped, at most MAX_TAGS. */
export function cleanTags(tags: unknown): string[] {
    if (!Array.isArray(tags)) return []
    return tags
        .filter((t): t is string => typeof t === 'string')
        .map((t) => t.trim().slice(0, MAX_TAG_LENGTH))
        .filter((t) => t.length > 0)
        .slice(0, MAX_TAGS)
}

export const FORUM_CATEGORIES: readonly ForumCategory[] = [
    'general',
    'movies',
    'tv-shows',
    'recommendations',
    'rankings',
    'announcements',
]

export function isForumCategory(value: unknown): value is ForumCategory {
    return typeof value === 'string' && (FORUM_CATEGORIES as readonly string[]).includes(value)
}

export const POLL_OPTION_MIN = 2
export const POLL_OPTION_MAX = 10
export const POLL_OPTION_MAX_LENGTH = 200

/**
 * The options of a poll, for create and edit alike: an array of 2 to 10
 * entries, of which at least 2 are non-empty strings; each trimmed and capped.
 */
export function cleanPollOptions(
    raw: unknown
): { ok: true; value: string[] } | { ok: false; error: string } {
    if (!Array.isArray(raw) || raw.length < POLL_OPTION_MIN || raw.length > POLL_OPTION_MAX) {
        return {
            ok: false,
            error: `options must be an array of ${POLL_OPTION_MIN}-${POLL_OPTION_MAX} strings`,
        }
    }
    const value = raw
        .filter((o): o is string => typeof o === 'string' && o.trim().length > 0)
        .map((o) => o.trim().slice(0, POLL_OPTION_MAX_LENGTH))
    if (value.length < POLL_OPTION_MIN) {
        return { ok: false, error: 'At least 2 non-empty options are required' }
    }
    return { ok: true, value }
}
