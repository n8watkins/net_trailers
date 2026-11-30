/**
 * @jest-environment node
 *
 * The custom-rows content route applies a collection's actor and director
 * filter: from the stored collection for a signed-in user, from the castIds and
 * directorId query parameters for a guest. The cascading fetch is mocked so the
 * test reads what the route hands it.
 */

import { NextRequest } from 'next/server'

import { GET } from '@/app/api/custom-rows/[id]/content/route'
import { verifyAuthentication } from '@/lib/auth-middleware'
import { loadUserPreferences } from '@/db/queries/userPreferences'
import { fetchWithUnifiedCascading } from '@/utils/unifiedCascadingFetch'
import { fetchWithPrioritizedGenres } from '@/utils/prioritizedGenreFetch'

jest.mock('@/lib/auth-middleware', () => ({ verifyAuthentication: jest.fn() }))
jest.mock('@/db/queries/userPreferences', () => ({ loadUserPreferences: jest.fn() }))
jest.mock('@/lib/childSafetyServer', () => ({ childSafetyForRequest: jest.fn(async () => false) }))
jest.mock('@/utils/unifiedCascadingFetch', () => ({ fetchWithUnifiedCascading: jest.fn() }))
jest.mock('@/utils/prioritizedGenreFetch', () => ({ fetchWithPrioritizedGenres: jest.fn() }))

const mockAuth = verifyAuthentication as jest.Mock
const mockLoad = loadUserPreferences as jest.Mock
const mockCascade = fetchWithUnifiedCascading as jest.Mock
const mockPlain = fetchWithPrioritizedGenres as jest.Mock

const empty = { results: [], page: 1, total_pages: 1, total_results: 0 }

function get(query: string, id = 'c1') {
    return GET(new NextRequest(`https://example.test/api/custom-rows/${id}/content?${query}`), {
        params: Promise.resolve({ id }),
    })
}

function signIn(collection: Record<string, unknown> | null) {
    mockAuth.mockResolvedValue({ authenticated: true, userId: 'u1' })
    mockLoad.mockResolvedValue({
        hiddenMovies: [],
        userCreatedWatchlists: collection ? [{ id: 'c1', ...collection }] : [],
    })
}

beforeEach(() => {
    jest.clearAllMocks()
    mockAuth.mockResolvedValue({ authenticated: false })
    mockCascade.mockResolvedValue(empty)
    mockPlain.mockResolvedValue(empty)
})

describe('custom-rows content route people filters', () => {
    it('applies the query parameters for a guest', async () => {
        const res = await get('genres=action&mediaType=movie&castIds=500,5081&directorId=525')
        expect(res.status).toBe(200)
        expect(mockPlain).not.toHaveBeenCalled()
        expect(mockCascade).toHaveBeenCalledTimes(1)
        expect(mockCascade.mock.calls[0][0]).toMatchObject({
            actorIds: [500, 5081],
            directorId: 525,
            genres: ['action'],
            mediaType: 'movie',
            infiniteEnabled: false,
        })
    })

    it('uses the cascading fetch for a director with no actor', async () => {
        await get('genres=action&mediaType=tv&directorId=525')
        expect(mockCascade.mock.calls[0][0]).toMatchObject({ actorIds: [], directorId: 525 })
        expect(mockPlain).not.toHaveBeenCalled()
    })

    it('uses the cascading fetch for a guest with mediaType both', async () => {
        await get('genres=action&mediaType=both&castIds=500')
        expect(mockCascade.mock.calls[0][0]).toMatchObject({ actorIds: [500], mediaType: 'both' })
        expect(mockPlain).not.toHaveBeenCalled()
    })

    it('keeps the plain genre fetch when there is no people filter', async () => {
        await get('genres=action&mediaType=movie')
        expect(mockCascade).not.toHaveBeenCalled()
        expect(mockPlain).toHaveBeenCalledTimes(1)
    })

    it('ignores invalid or oversized parameters', async () => {
        const eleven = Array.from({ length: 11 }, (_, i) => i + 1).join(',')
        await get(`genres=action&castIds=${eleven}&directorId=-4`)
        await get('genres=action&castIds=abc,5&directorId=1.5')
        expect(mockCascade).not.toHaveBeenCalled()
        expect(mockPlain).toHaveBeenCalledTimes(2)
    })

    it('prefers the stored collection over the query parameters', async () => {
        signIn({
            advancedFilters: { withCastIds: [1], withDirectorIds: [2] },
            canGenerateMore: true,
        })
        await get('genres=action&castIds=9&directorId=8&page=4')
        expect(mockCascade.mock.calls[0][0]).toMatchObject({
            actorIds: [1],
            directorId: 2,
            infiniteEnabled: true,
        })
    })

    it('does not take query parameters over a stored collection without a people filter', async () => {
        signIn({ advancedFilters: {} })
        await get('genres=action&castIds=9&directorId=8')
        expect(mockCascade).not.toHaveBeenCalled()
        expect(mockPlain).toHaveBeenCalledTimes(1)
    })

    it('uses the query parameters for a signed-in user whose collection is not stored', async () => {
        signIn(null)
        await get('genres=action&castIds=9')
        expect(mockCascade.mock.calls[0][0]).toMatchObject({ actorIds: [9] })
    })

    it('still serves pages 1-3 of a stored collection from its cache', async () => {
        signIn({
            advancedFilters: { withCastIds: [1] },
            cachedContentIds: [11, 12],
        })
        const fetchMock = jest.fn(async () => ({
            ok: true,
            json: async () => ({ id: 11, title: 'T' }),
        }))
        const original = global.fetch
        global.fetch = fetchMock as unknown as typeof fetch
        try {
            const res = await get('genres=action&mediaType=movie&page=1&castIds=9')
            const body = await res.json()
            expect(body.from_cache).toBe(true)
            expect(body.results).toHaveLength(2)
            expect(mockCascade).not.toHaveBeenCalled()
        } finally {
            global.fetch = original
        }
    })

    it('does not use the cache for a guest', async () => {
        const fetchMock = jest.fn()
        const original = global.fetch
        global.fetch = fetchMock as unknown as typeof fetch
        try {
            const res = await get('genres=action&castIds=9&page=2')
            const body = await res.json()
            expect(body.from_cache).toBeUndefined()
            expect(fetchMock).not.toHaveBeenCalled()
            expect(mockCascade).toHaveBeenCalledWith(expect.anything(), 2, expect.any(String))
        } finally {
            global.fetch = original
        }
    })
})
