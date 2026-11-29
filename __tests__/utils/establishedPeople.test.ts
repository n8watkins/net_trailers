import {
    ESTABLISHED_TITLE_MIN_VOTES,
    filterEstablishedPeople,
    isEstablishedPerson,
} from '../../utils/establishedPeople'

const title = (vote_count: number, adult = false) => ({ adult, vote_count })

describe('isEstablishedPerson', () => {
    it('keeps a person known for a widely seen title', () => {
        expect(isEstablishedPerson({ adult: false, known_for: [title(12982), title(40)] })).toBe(
            true
        )
    })

    it('keeps a person whose best title sits exactly on the threshold', () => {
        expect(isEstablishedPerson({ known_for: [title(ESTABLISHED_TITLE_MIN_VOTES)] })).toBe(true)
    })

    it('drops a person TMDB does not flag but who is known only for obscure titles', () => {
        // The shape of the performers that reached the home page: adult false
        // on the person and on every title, a few dozen votes at most.
        expect(
            isEstablishedPerson({ adult: false, known_for: [title(27), title(19), title(13)] })
        ).toBe(false)
    })

    it('drops a person TMDB flags as adult, whatever their titles', () => {
        expect(isEstablishedPerson({ adult: true, known_for: [title(20000)] })).toBe(false)
    })

    it('does not count an adult title toward the threshold', () => {
        expect(isEstablishedPerson({ known_for: [title(20000, true), title(12)] })).toBe(false)
    })

    it('drops a person with no known-for titles or none with a vote count', () => {
        expect(isEstablishedPerson({ known_for: [] })).toBe(false)
        expect(isEstablishedPerson({})).toBe(false)
        expect(isEstablishedPerson({ known_for: [{ adult: false }] })).toBe(false)
        expect(isEstablishedPerson(null)).toBe(false)
    })
})

describe('filterEstablishedPeople', () => {
    it('keeps the established people in their original order', () => {
        const people = [
            { name: 'A', known_for: [title(9000)] },
            { name: 'B', known_for: [title(30)] },
            { name: 'C', known_for: [title(700)] },
            { name: 'D', adult: true, known_for: [title(9000)] },
        ]
        expect(filterEstablishedPeople(people).map((p) => p.name)).toEqual(['A', 'C'])
    })
})
