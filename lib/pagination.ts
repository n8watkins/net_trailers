/**
 * Query-string paging for list routes.
 *
 * SQLite treats a negative LIMIT as "no limit", so `?limit=-1` must never reach
 * the database. `clampLimit` always returns a whole number from 1 to `max`, and
 * `clampOffset` a whole number from 0, whatever the caller sent (including
 * nothing, NaN or Infinity).
 */

function whole(raw: string | null | undefined): number | null {
    if (raw === null || raw === undefined || raw.trim() === '') return null
    const n = Number(raw)
    return Number.isFinite(n) ? Math.trunc(n) : null
}

/** A page size in 1..max; `fallback` (itself clamped) when missing or not a number. */
export function clampLimit(raw: string | null | undefined, fallback: number, max: number): number {
    const n = whole(raw) ?? fallback
    return Math.min(Math.max(n, 1), max)
}

/** A row offset of at least 0; 0 when missing or not a number. */
export function clampOffset(raw: string | null | undefined): number {
    return Math.max(whole(raw) ?? 0, 0)
}

/** Both at once, from a URLSearchParams. */
export function parsePagination(
    searchParams: URLSearchParams,
    defaultLimit: number,
    maxLimit: number
): { limit: number; offset: number } {
    return {
        limit: clampLimit(searchParams.get('limit'), defaultLimit, maxLimit),
        offset: clampOffset(searchParams.get('offset')),
    }
}
