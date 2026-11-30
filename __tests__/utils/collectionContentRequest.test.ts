import {
    appendPeopleFilters,
    MAX_CAST_IDS,
    parsePeopleFilterParams,
    resolvePeopleFilters,
} from '../../utils/collectionContentRequest'

const query = (value: string) => new URLSearchParams(value)

describe('appendPeopleFilters', () => {
    it('adds the cast and director IDs', () => {
        const params = new URLSearchParams('genres=action')
        appendPeopleFilters(params, { withCastIds: [500, 5081], withDirectorIds: [525] })
        expect(params.get('castIds')).toBe('500,5081')
        expect(params.get('directorId')).toBe('525')
        expect(params.get('genres')).toBe('action')
    })

    it('reads the deprecated single director', () => {
        const params = new URLSearchParams()
        appendPeopleFilters(params, { withDirectorId: 525 })
        expect(params.get('directorId')).toBe('525')
        expect(params.has('castIds')).toBe(false)
    })

    it('adds nothing for a collection without people filters', () => {
        for (const filters of [undefined, null, {}, { withCastIds: [], withCast: ['x'] }]) {
            const params = new URLSearchParams('genres=action')
            appendPeopleFilters(params, filters)
            expect(params.toString()).toBe('genres=action')
        }
    })

    it('drops invalid IDs and caps the list', () => {
        const params = new URLSearchParams()
        const many = Array.from({ length: 15 }, (_, i) => i + 1)
        appendPeopleFilters(params, { withCastIds: [0, -3, 1.5, ...many] })
        expect(params.get('castIds')?.split(',')).toHaveLength(MAX_CAST_IDS)
    })
})

describe('parsePeopleFilterParams', () => {
    it('reads cast and director IDs', () => {
        expect(parsePeopleFilterParams(query('castIds=500,5081&directorId=525'))).toEqual({
            castIds: [500, 5081],
            directorId: 525,
        })
    })

    it('reads a director on its own', () => {
        expect(parsePeopleFilterParams(query('directorId=525'))).toEqual({
            castIds: [],
            directorId: 525,
        })
    })

    it('returns nothing when no parameters are given', () => {
        expect(parsePeopleFilterParams(query('genres=action'))).toEqual({
            castIds: [],
            directorId: undefined,
        })
    })

    it('ignores anything that is not a positive integer', () => {
        for (const bad of ['abc', '0', '-5', '1.5', '1e3', '12abc', '', '1,,2', '1,x']) {
            const p = new URLSearchParams()
            p.set('castIds', bad)
            p.set('directorId', bad)
            expect(parsePeopleFilterParams(p)).toEqual({ castIds: [], directorId: undefined })
        }
        expect(parsePeopleFilterParams(query('directorId=99999999999999999999')).directorId).toBe(
            undefined
        )
    })

    it('ignores a cast list of more than ten IDs', () => {
        const ids = Array.from({ length: MAX_CAST_IDS + 1 }, (_, i) => i + 1).join(',')
        expect(parsePeopleFilterParams(query(`castIds=${ids}`)).castIds).toEqual([])
        const ten = Array.from({ length: MAX_CAST_IDS }, (_, i) => i + 1)
        expect(parsePeopleFilterParams(query(`castIds=${ten.join(',')}`)).castIds).toEqual(ten)
    })

    it('removes duplicate cast IDs', () => {
        expect(parsePeopleFilterParams(query('castIds=5,5,6')).castIds).toEqual([5, 6])
    })
})

describe('resolvePeopleFilters', () => {
    it('prefers the stored collection over the query parameters', () => {
        const stored = { advancedFilters: { withCastIds: [1], withDirectorIds: [2] } }
        expect(resolvePeopleFilters(stored, query('castIds=9&directorId=8'))).toEqual({
            castIds: [1],
            directorId: 2,
        })
    })

    it('does not fall back to the parameters when the stored collection has no filters', () => {
        expect(resolvePeopleFilters({}, query('castIds=9&directorId=8'))).toEqual({
            castIds: [],
            directorId: undefined,
        })
    })

    it('uses the query parameters when there is no stored collection', () => {
        expect(resolvePeopleFilters(null, query('castIds=9&directorId=8'))).toEqual({
            castIds: [9],
            directorId: 8,
        })
    })
})
