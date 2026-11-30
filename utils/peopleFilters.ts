import type { AdvancedFilters } from '../types/collections'

/** A person picked in a cast and crew search (the TMDB fields the filters need) */
export interface PickedPerson {
    id: number
    name: string
    known_for_department: string
}

type PeopleFilters = Pick<
    AdvancedFilters,
    'withCast' | 'withCastIds' | 'withDirector' | 'withDirectorIds'
>

/**
 * Turn the picked people into the cast and director filters.
 *
 * Names are for display and IDs are what the content routes query with, so the
 * two are always written together. An empty group is `undefined`, which clears
 * that filter when the result is spread over the existing filters.
 */
export function peopleToFilters(people: readonly PickedPerson[]): PeopleFilters {
    const actors = people.filter((p) => p.known_for_department === 'Acting')
    const directors = people.filter((p) => p.known_for_department === 'Directing')

    return {
        withCast: actors.length > 0 ? actors.map((p) => p.name) : undefined,
        withCastIds: actors.length > 0 ? actors.map((p) => p.id) : undefined,
        withDirector: directors.length > 0 ? directors.map((p) => p.name) : undefined,
        withDirectorIds: directors.length > 0 ? directors.map((p) => p.id) : undefined,
    }
}

/**
 * The director a collection filters by.
 *
 * Collections saved today hold `withDirectorIds`; older ones hold the single
 * `withDirectorId`. The content fetch takes one director, so the first is used.
 */
export function getDirectorId(filters: AdvancedFilters | null | undefined): number | undefined {
    return filters?.withDirectorIds?.[0] ?? filters?.withDirectorId
}
