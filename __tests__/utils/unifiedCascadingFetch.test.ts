/**
 * @jest-environment node
 */

import { fetchWithUnifiedCascading } from '../../utils/unifiedCascadingFetch'

const page = (total: number) => ({
    ok: true,
    json: async () => ({ results: [{ id: 1 }], page: 1, total_pages: total, total_results: 1 }),
})

describe('fetchWithUnifiedCascading with a director and no actors', () => {
    const original = global.fetch
    let fetchMock: jest.Mock

    beforeEach(() => {
        fetchMock = jest.fn(async () => page(2))
        global.fetch = fetchMock as unknown as typeof fetch
    })
    afterEach(() => {
        global.fetch = original
    })

    it('filters by the director even when infinite content is off', async () => {
        const data = await fetchWithUnifiedCascading(
            {
                actorIds: [],
                directorId: 525,
                genres: ['drama'],
                mediaType: 'movie',
                infiniteEnabled: false,
            },
            1,
            'key'
        )
        expect(data.results).toHaveLength(1)
        const urls = fetchMock.mock.calls.map((c) => new URL(c[0] as string))
        expect(urls.length).toBeGreaterThan(0)
        for (const url of urls) {
            expect(url.searchParams.get('with_crew')).toBe('525')
            expect(url.searchParams.has('with_cast')).toBe(false)
        }
    })

    it('does not add a genre-only tier when infinite content is off', async () => {
        await fetchWithUnifiedCascading(
            {
                actorIds: [],
                directorId: 526,
                genres: ['drama'],
                mediaType: 'movie',
                infiniteEnabled: false,
            },
            1,
            'key'
        )
        for (const call of fetchMock.mock.calls) {
            expect(new URL(call[0] as string).searchParams.get('with_crew')).toBe('526')
        }
    })
})
