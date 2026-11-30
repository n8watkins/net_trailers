import type { AdvancedFilters } from '../types/collections'
import { getDirectorId } from './peopleFilters'

/** Most cast IDs a content request may carry. */
export const MAX_CAST_IDS = 10

/** The actor and director a collection filters by, as the content route reads them. */
export interface PeopleFilterIds {
    castIds: number[]
    directorId?: number
}

const POSITIVE_INTEGER = /^[1-9]\d*$/

function toPersonId(value: string | number): number | undefined {
    const text = typeof value === 'number' ? String(value) : value.trim()
    if (!POSITIVE_INTEGER.test(text)) return undefined
    const id = Number(text)
    return Number.isSafeInteger(id) ? id : undefined
}

/**
 * Add a collection's actor and director filter to a content request.
 *
 * A guest's collection lives in the browser, so the server cannot look the
 * filter up: the request carries it as `castIds=500,5081` and `directorId=525`.
 * Collections without people filters add nothing, so their requests are unchanged.
 */
export function appendPeopleFilters(
    params: URLSearchParams,
    filters: AdvancedFilters | null | undefined
): void {
    const castIds = (filters?.withCastIds ?? [])
        .map(toPersonId)
        .filter((id): id is number => id !== undefined)
        .slice(0, MAX_CAST_IDS)
    if (castIds.length > 0) {
        params.append('castIds', castIds.join(','))
    }

    const directorId = getDirectorId(filters)
    const validDirectorId = directorId === undefined ? undefined : toPersonId(directorId)
    if (validDirectorId !== undefined) {
        params.append('directorId', String(validDirectorId))
    }
}

/**
 * Read the people filter from a request's query string.
 *
 * Strict: only positive integers count, at most MAX_CAST_IDS cast IDs, and
 * anything else is ignored (a list with a bad entry or too many entries gives
 * no cast filter at all, never a partial one).
 */
export function parsePeopleFilterParams(searchParams: URLSearchParams): PeopleFilterIds {
    const castParam = searchParams.get('castIds')
    let castIds: number[] = []
    if (castParam) {
        const parts = castParam.split(',')
        const ids = parts.map(toPersonId)
        const valid =
            parts.length <= MAX_CAST_IDS && ids.every((id): id is number => id !== undefined)
        if (valid) {
            castIds = Array.from(new Set(ids as number[]))
        }
    }

    const directorParam = searchParams.get('directorId')
    const directorId = directorParam ? toPersonId(directorParam) : undefined

    return { castIds, directorId }
}

/**
 * The people filter a request applies: the stored collection's filters when
 * there is a stored collection, otherwise the query parameters.
 */
export function resolvePeopleFilters(
    collection: { advancedFilters?: AdvancedFilters } | null | undefined,
    searchParams: URLSearchParams
): PeopleFilterIds {
    if (collection) {
        const stored = collection.advancedFilters
        return { castIds: stored?.withCastIds ?? [], directorId: getDirectorId(stored) }
    }
    return parsePeopleFilterParams(searchParams)
}
