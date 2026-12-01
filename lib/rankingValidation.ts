/**
 * One validator for the fields of a ranking, shared by the create and update
 * routes (app/api/rankings) so both enforce the same bounds.
 *
 * Ranked items arrive from the browser and are stored as JSON, so each item is
 * rebuilt from a whitelist: only the fields the ranking pages read are kept and
 * every string, list and number is bounded.
 */

import { RANKING_CONSTRAINTS, type RankedItem } from '@/types/rankings'
import type { Content } from '@/typings'

export type ValidationResult<T> = { ok: true; value: T } | { ok: false; error: string }

const fail = (error: string): { ok: false; error: string } => ({ ok: false, error })

const isRecord = (v: unknown): v is Record<string, unknown> =>
    typeof v === 'object' && v !== null && !Array.isArray(v)

function str(v: unknown, max: number): string | undefined {
    return typeof v === 'string' ? v.slice(0, max) : undefined
}

function num(v: unknown): number | undefined {
    return typeof v === 'number' && Number.isFinite(v) ? v : undefined
}

function intList(v: unknown, maxItems: number): number[] | undefined {
    if (!Array.isArray(v)) return undefined
    return v.slice(0, maxItems).filter((n): n is number => Number.isInteger(n))
}

function strList(v: unknown, maxItems: number, maxLen: number): string[] | undefined {
    if (!Array.isArray(v)) return undefined
    return v
        .slice(0, maxItems)
        .filter((s): s is string => typeof s === 'string')
        .map((s) => s.slice(0, maxLen))
}

/** Keep only the fields of a movie or TV show that the ranking pages use. */
export function sanitizeRankedContent(raw: unknown): Content | null {
    if (!isRecord(raw)) return null
    const id = raw.id
    if (typeof id !== 'number' || !Number.isInteger(id) || id <= 0) return null
    const mediaType = raw.media_type
    if (mediaType !== 'movie' && mediaType !== 'tv') return null

    const out: Record<string, unknown> = { id, media_type: mediaType }
    const set = (key: string, value: unknown) => {
        if (value !== undefined) out[key] = value
    }

    set('backdrop_path', str(raw.backdrop_path, 200))
    set('poster_path', str(raw.poster_path, 200))
    set('overview', str(raw.overview, 2000))
    set('original_language', str(raw.original_language, 10))
    set('popularity', num(raw.popularity))
    set('vote_average', num(raw.vote_average))
    set('vote_count', num(raw.vote_count))
    set('genre_ids', intList(raw.genre_ids, 20))
    set('origin_country', strList(raw.origin_country, 10, 8))
    if (Array.isArray(raw.genres)) {
        out.genres = raw.genres
            .slice(0, 20)
            .filter(isRecord)
            .map((g) => ({ id: num(g.id) ?? 0, name: str(g.name, 60) ?? '' }))
    }

    if (mediaType === 'movie') {
        const title = str(raw.title, 300)
        if (!title) return null
        out.title = title
        set('original_title', str(raw.original_title, 300))
        set('release_date', str(raw.release_date, 20))
        set('runtime', num(raw.runtime))
        if (typeof raw.adult === 'boolean') out.adult = raw.adult
    } else {
        const name = str(raw.name, 300)
        if (!name) return null
        out.name = name
        set('original_name', str(raw.original_name, 300))
        set('first_air_date', str(raw.first_air_date, 20))
        set('last_air_date', str(raw.last_air_date, 20))
    }
    return out as unknown as Content
}

/** Validate and rebuild the ranked items of a ranking. */
export function sanitizeRankedItems(raw: unknown): ValidationResult<RankedItem[]> {
    if (!Array.isArray(raw)) return fail('rankedItems must be an array')
    if (raw.length > RANKING_CONSTRAINTS.MAX_ITEM_COUNT) {
        return fail(`A ranking can have at most ${RANKING_CONSTRAINTS.MAX_ITEM_COUNT} items`)
    }
    const items: RankedItem[] = []
    for (const [index, entry] of raw.entries()) {
        if (!isRecord(entry)) return fail('Each ranked item must be an object')
        const content = sanitizeRankedContent(entry.content)
        if (!content) return fail('Each ranked item needs a valid movie or TV show')
        let note: string | undefined
        if (entry.note !== undefined && entry.note !== null) {
            if (typeof entry.note !== 'string') return fail('note must be a string')
            if (entry.note.length > RANKING_CONSTRAINTS.MAX_NOTE_LENGTH) {
                return fail(
                    `note must be at most ${RANKING_CONSTRAINTS.MAX_NOTE_LENGTH} characters`
                )
            }
            note = entry.note.trim() || undefined
        }
        const addedAt = num(entry.addedAt)
        items.push({
            position: index + 1,
            content,
            ...(note ? { note } : {}),
            addedAt: addedAt && addedAt > 0 ? addedAt : Date.now(),
        })
    }
    return { ok: true, value: items }
}

export interface ValidRankingFields {
    title?: string
    description?: string
    isPublic?: boolean
    itemCount?: number
    rankedItems?: RankedItem[]
}

/**
 * Validate the fields of a create or update request. On create, title and
 * itemCount are required; on update every field is optional but, when present,
 * must pass the same checks.
 */
export function validateRankingFields(
    body: unknown,
    mode: 'create' | 'update'
): ValidationResult<ValidRankingFields> {
    if (!isRecord(body)) return fail('Invalid request body')
    const value: ValidRankingFields = {}

    if (mode === 'create' || body.title !== undefined) {
        const title = body.title
        if (
            typeof title !== 'string' ||
            title.trim().length < RANKING_CONSTRAINTS.MIN_TITLE_LENGTH
        ) {
            return fail(`title must be at least ${RANKING_CONSTRAINTS.MIN_TITLE_LENGTH} characters`)
        }
        value.title = title.trim().slice(0, RANKING_CONSTRAINTS.MAX_TITLE_LENGTH)
    }

    if (body.description !== undefined && body.description !== null) {
        if (typeof body.description !== 'string') return fail('description must be a string')
        value.description = body.description
            .trim()
            .slice(0, RANKING_CONSTRAINTS.MAX_DESCRIPTION_LENGTH)
    }

    if (body.isPublic !== undefined) {
        if (typeof body.isPublic !== 'boolean') return fail('isPublic must be true or false')
        value.isPublic = body.isPublic
    }

    if (mode === 'create' || body.itemCount !== undefined) {
        const count = body.itemCount
        if (
            typeof count !== 'number' ||
            !Number.isInteger(count) ||
            count < RANKING_CONSTRAINTS.MIN_ITEM_COUNT
        ) {
            return fail(`itemCount must be at least ${RANKING_CONSTRAINTS.MIN_ITEM_COUNT}`)
        }
        if (count > RANKING_CONSTRAINTS.MAX_ITEM_COUNT) {
            return fail(`itemCount must be at most ${RANKING_CONSTRAINTS.MAX_ITEM_COUNT}`)
        }
        value.itemCount = count
    }

    if (body.rankedItems !== undefined) {
        const items = sanitizeRankedItems(body.rankedItems)
        if (!items.ok) return items
        value.rankedItems = items.value
    }

    return { ok: true, value }
}
