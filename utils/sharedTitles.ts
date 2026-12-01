/**
 * What a collection share link holds and shows, used by both the server (the
 * snapshot taken when the link is made, the public payload) and the client
 * (whether the collection page offers Share).
 */

import type { UserList } from '../types/collections'
import { COLLECTION_CONSTRAINTS } from '../types/collections'
import type { SharedTitle } from '../types/sharing'

/** The virtual Watch Later list; it is not a saved collection the server can snapshot. */
const WATCH_LATER_ID = 'default-watchlist'

function text(value: unknown): string | undefined {
    return typeof value === 'string' ? value : undefined
}

function imagePath(value: unknown): string | null {
    return typeof value === 'string' && value.length > 0 ? value : null
}

/**
 * One saved title reduced to the fields a title card needs, or null when it
 * is not a movie or TV show with a positive integer id. A title saved
 * without `media_type` is read the way TMDB names it: `title` for a movie,
 * `name` for a show.
 */
export function toSharedTitle(value: unknown): SharedTitle | null {
    if (!value || typeof value !== 'object') return null
    const item = value as Record<string, unknown>
    const id = item.id
    if (typeof id !== 'number' || !Number.isInteger(id) || id <= 0) return null

    let mediaType: 'movie' | 'tv' | null = null
    if (item.media_type === 'movie' || item.media_type === 'tv') mediaType = item.media_type
    else if (typeof item.title === 'string') mediaType = 'movie'
    else if (typeof item.name === 'string') mediaType = 'tv'
    if (!mediaType) return null

    const voteAverage = typeof item.vote_average === 'number' ? item.vote_average : 0
    const genreIds = Array.isArray(item.genre_ids)
        ? item.genre_ids.filter((g): g is number => Number.isInteger(g)).slice(0, 20)
        : []

    const shared: SharedTitle = {
        id,
        media_type: mediaType,
        poster_path: imagePath(item.poster_path),
        backdrop_path: imagePath(item.backdrop_path),
        vote_average: Number.isFinite(voteAverage) ? voteAverage : 0,
        genre_ids: genreIds,
    }
    if (mediaType === 'movie') {
        shared.title = text(item.title) ?? ''
        const date = text(item.release_date)
        if (date) shared.release_date = date
    } else {
        shared.name = text(item.name) ?? ''
        const date = text(item.first_air_date)
        if (date) shared.first_air_date = date
    }
    if (item.adult === true) shared.adult = true
    return shared
}

/**
 * A collection's saved titles as a share snapshot holds them: card fields
 * only, each title once, in the collection's order, at most a full collection.
 */
export function toSharedTitles(items: readonly unknown[] | null | undefined): SharedTitle[] {
    const seen = new Set<string>()
    const titles: SharedTitle[] = []
    for (const item of items ?? []) {
        const shared = toSharedTitle(item)
        if (!shared) continue
        const key = `${shared.media_type}-${shared.id}`
        if (seen.has(key)) continue
        seen.add(key)
        titles.push(shared)
        if (titles.length >= COLLECTION_CONSTRAINTS.MAX_ITEMS_PER_COLLECTION) break
    }
    return titles
}

/**
 * Whether a signed-in owner can make a share link of this collection: a saved
 * collection (not the virtual Watch Later list) with at least one saved title.
 *
 * A link shows the saved titles as they were when it was made. Titles a genre
 * collection finds live on TMDB are not saved, so a collection without saved
 * titles would open empty and is not offered.
 */
export function canShareCollection(collection: Pick<UserList, 'id' | 'items'>): boolean {
    if (collection.id === WATCH_LATER_ID) return false
    return toSharedTitles(collection.items).length > 0
}
