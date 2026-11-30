/** Shared input cleaning for forum posts and polls. */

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
