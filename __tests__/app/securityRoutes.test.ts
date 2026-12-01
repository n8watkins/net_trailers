/**
 * @jest-environment node
 *
 * Route-level input checks that need no database.
 */

import { NextRequest } from 'next/server'

import { isNumericId } from '@/lib/numericId'
import { cleanTags } from '@/lib/forumInput'

const updateThread = jest.fn().mockResolvedValue({ id: 't1' })

jest.mock('@/auth', () => ({ auth: jest.fn().mockResolvedValue(null) }))
jest.mock('@/lib/cloudflare/env', () => ({ cloudflareEnv: () => undefined }))
jest.mock('@/lib/auth-middleware', () => ({
    withAuth:
        (handler: (r: NextRequest, userId: string, c?: unknown) => unknown) =>
        (request: NextRequest, context?: unknown) =>
            handler(request, 'u1', context),
}))
jest.mock('@/db/queries/_helpers', () => ({
    currentUserId: jest.fn().mockResolvedValue('u1'),
    isCurrentUserAdmin: jest.fn().mockResolvedValue(false),
}))
jest.mock('@/db/queries/threads', () => ({
    deleteThread: jest.fn(),
    getThreadById: jest.fn(),
    hasLikedThread: jest.fn(),
    incrementThreadViews: jest.fn(),
    updateThread: (...args: unknown[]) => updateThread(...args),
}))

describe('isNumericId', () => {
    it.each(['1', '550', '123456'])('accepts %s', (v) => expect(isNumericId(v)).toBe(true))
    it.each(['', 'abc', '12/../3', '1?api_key=x', '12 ', '-1', '1.5', '1e3', '１２'])(
        'rejects %j',
        (v) => expect(isNumericId(v)).toBe(false)
    )
    it('rejects non-strings', () => {
        expect(isNumericId(12)).toBe(false)
        expect(isNumericId(null)).toBe(false)
    })
})

describe('TMDB id routes answer 400 for a bad id', () => {
    beforeAll(() => {
        process.env.TMDB_API_KEY = 'test-key'
    })

    it('people/[id]', async () => {
        const { GET } = await import('@/app/api/people/[id]/route')
        const res = await GET(new NextRequest('http://localhost/api/people/x'), {
            params: Promise.resolve({ id: '1/../../x' }),
        })
        expect(res.status).toBe(400)
    })

    it('people/[id]/credits', async () => {
        const { GET } = await import('@/app/api/people/[id]/credits/route')
        const res = await GET(new NextRequest('http://localhost/api/people/x/credits'), {
            params: Promise.resolve({ id: 'abc' }),
        })
        expect(res.status).toBe(400)
    })

    it('movies/details/[id] and tv/details/[id]', async () => {
        const movies = await import('@/app/api/movies/details/[id]/route')
        const tv = await import('@/app/api/tv/details/[id]/route')
        const req = new NextRequest('http://localhost/api/x')
        expect((await movies.GET(req, { params: Promise.resolve({ id: '1?x=2' }) })).status).toBe(
            400
        )
        expect((await tv.GET(req, { params: Promise.resolve({ id: '../1' }) })).status).toBe(400)
    })
})

describe('cleanTags', () => {
    it('keeps only trimmed, capped string tags, at most five', () => {
        const out = cleanTags([' a ', 5, '', 'x'.repeat(50), 'b', 'c', 'd', 'e', 'f'])
        expect(out).toEqual(['a', 'x'.repeat(30), 'b', 'c', 'd'])
        expect(cleanTags('nope')).toEqual([])
    })
})

describe('PATCH /api/threads/[id]', () => {
    it('keeps only the author uploads, valid category and clean tags', async () => {
        const { PATCH } = await import('@/app/api/threads/[id]/route')
        const req = new NextRequest('http://localhost/api/threads/t1', {
            method: 'PATCH',
            body: JSON.stringify({
                category: 'not-a-category',
                tags: [' ok ', 7],
                images: [
                    '/uploads/u1/aaaa-bbbb.png',
                    '/uploads/someone-else/aaaa.png',
                    'https://evil.example/x.png',
                    42,
                ],
            }),
        })
        await PATCH(req, { params: Promise.resolve({ id: 't1' }) })
        const patch = updateThread.mock.calls[0][3]
        expect(patch.images).toEqual(['/uploads/u1/aaaa-bbbb.png'])
        expect(patch.tags).toEqual(['ok'])
        expect(patch).not.toHaveProperty('category')
    })
})
