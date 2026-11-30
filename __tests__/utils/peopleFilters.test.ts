import { getDirectorId, peopleToFilters } from '../../utils/peopleFilters'
import { toTMDBGenreParam } from '../../utils/genreMapping'

const cruise = { id: 500, name: 'Tom Cruise', known_for_department: 'Acting' }
const blunt = { id: 5081, name: 'Emily Blunt', known_for_department: 'Acting' }
const nolan = { id: 525, name: 'Christopher Nolan', known_for_department: 'Directing' }
const writer = { id: 9, name: 'A Writer', known_for_department: 'Writing' }

describe('peopleToFilters', () => {
    it('writes names and IDs together for actors and directors', () => {
        expect(peopleToFilters([cruise, nolan, blunt])).toEqual({
            withCast: ['Tom Cruise', 'Emily Blunt'],
            withCastIds: [500, 5081],
            withDirector: ['Christopher Nolan'],
            withDirectorIds: [525],
        })
    })

    it('keeps the actor when a director is added after it', () => {
        const filters = { ratingMin: 7, ...peopleToFilters([cruise]) }
        const next = { ...filters, ...peopleToFilters([cruise, nolan]) }
        expect(next.withCastIds).toEqual([500])
        expect(next.withDirectorIds).toEqual([525])
        expect(next.ratingMin).toBe(7)
    })

    it('clears a group when its last person is removed', () => {
        const filters = { ...peopleToFilters([cruise, nolan]) }
        const next = { ...filters, ...peopleToFilters([nolan]) }
        expect(next.withCast).toBeUndefined()
        expect(next.withCastIds).toBeUndefined()
        expect(next.withDirector).toEqual(['Christopher Nolan'])
    })

    it('ignores people who are neither actors nor directors', () => {
        expect(peopleToFilters([writer])).toEqual({
            withCast: undefined,
            withCastIds: undefined,
            withDirector: undefined,
            withDirectorIds: undefined,
        })
    })
})

describe('getDirectorId', () => {
    it('reads the current list field first', () => {
        expect(getDirectorId({ withDirectorIds: [525, 7], withDirectorId: 1 })).toBe(525)
    })

    it('falls back to the older single field', () => {
        expect(getDirectorId({ withDirectorId: 1 })).toBe(1)
        expect(getDirectorId({ withDirectorIds: [], withDirectorId: 1 })).toBe(1)
    })

    it('is undefined without a director', () => {
        expect(getDirectorId({})).toBeUndefined()
        expect(getDirectorId(undefined)).toBeUndefined()
    })
})

describe('toTMDBGenreParam', () => {
    it('turns unified genre IDs into TMDB numbers', () => {
        expect(toTMDBGenreParam(['action'], 'movie')).toBe('28')
        expect(toTMDBGenreParam(['action'], 'tv')).toBe('10759')
    })

    it('joins with a pipe for OR and a comma for AND', () => {
        expect(toTMDBGenreParam(['action', 'comedy'], 'movie', 'OR')).toBe('28|35')
        expect(toTMDBGenreParam(['action', 'comedy'], 'movie', 'AND')).toBe('28,35')
    })

    it('is empty when nothing maps', () => {
        expect(toTMDBGenreParam([], 'movie')).toBe('')
        expect(toTMDBGenreParam(['not-a-genre'], 'movie')).toBe('')
    })
})
