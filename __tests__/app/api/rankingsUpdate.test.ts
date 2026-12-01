/**
 * @jest-environment node
 *
 * PATCH /api/rankings/[id] validates like create does, keeps only known item
 * fields and is rate limited. Real in-memory libSQL and the real routes.
 */

import { readFileSync, readdirSync } from 'fs'
import path from 'path'

import { eq, sql } from 'drizzle-orm'
import { NextRequest } from 'next/server'

import { auth } from '@/auth'
import { db } from '@/db'
import { createRanking, getRanking } from '@/db/queries/rankings'
import { rankings, rateLimits, users } from '@/db/schema'

import { PATCH } from '@/app/api/rankings/[id]/route'
import { POST as createPOST } from '@/app/api/rankings/route'

jest.mock('@/lib/cloudflare/env', () => ({ cloudflareEnv: () => undefined }))

const mockAuth = auth as unknown as jest.Mock
const OWNER = 'rank-owner'
let rankingId: string

const movie = (id: number, extra: Record<string, unknown> = {}) => ({
    id,
    media_type: 'movie',
    title: `Movie ${id}`,
    poster_path: `/p${id}.jpg`,
    backdrop_path: `/b${id}.jpg`,
    overview: 'An overview',
    vote_average: 7.5,
    release_date: '2020-01-01',
    genre_ids: [28],
    ...extra,
})
const item = (id: number, extra: Record<string, unknown> = {}) => ({
    position: id,
    content: movie(id),
    addedAt: 1,
    ...extra,
})

const patch = (body: unknown) =>
    PATCH(
        new NextRequest(`https://nt.example/api/rankings/${rankingId}`, {
            method: 'PATCH',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(body),
        }),
        { params: Promise.resolve({ id: rankingId }) }
    )
const create = (body: unknown) =>
    createPOST(
        new NextRequest('https://nt.example/api/rankings', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(body),
        })
    )

beforeAll(async () => {
    const migDir = path.join(process.cwd(), 'db/migrations')
    for (const file of readdirSync(migDir)
        .filter((f) => f.endsWith('.sql'))
        .sort()) {
        const statements = readFileSync(path.join(migDir, file), 'utf-8')
            .split('--> statement-breakpoint')
            .map((s) => s.trim())
            .filter(Boolean)
        for (const stmt of statements) await db.run(sql.raw(stmt))
    }
    await db.insert(users).values({ id: OWNER, email: 'owner@example.com', name: 'Owner' })
})

beforeEach(async () => {
    await db.delete(rateLimits)
    await db.delete(rankings)
    const r = await createRanking(OWNER, 'Owner', undefined, undefined, {
        title: 'My best films',
        itemCount: 3,
    })
    rankingId = r.id
    mockAuth.mockResolvedValue({
        user: { id: OWNER, email: 'owner@example.com', isAdmin: false, signedInAt: Date.now() },
        expires: new Date(Date.now() + 86400000).toISOString(),
    })
})

describe('PATCH /api/rankings/[id]', () => {
    it('rejects more items than the ranking limit', async () => {
        const items = Array.from({ length: 101 }, (_, i) => item(i + 1))
        expect((await patch({ rankedItems: items })).status).toBe(400)
        expect((await getRanking(rankingId))?.rankedItems).toHaveLength(0)
    })

    it('keeps only the known fields of an item and of its content', async () => {
        const res = await patch({
            rankedItems: [
                item(1, { evil: 'x'.repeat(5000), content: movie(1, { junk: 'y'.repeat(5000) }) }),
                item(2),
                item(3),
            ],
        })
        expect(res.status).toBe(200)
        const stored = (await getRanking(rankingId))!.rankedItems
        expect(Object.keys(stored[0]).sort()).toEqual(['addedAt', 'content', 'position'])
        expect(stored[0].content).toEqual(movie(1))
        expect(JSON.stringify(stored)).not.toContain('xxxx')
    })

    it('rejects an oversize note and a note that is not a string', async () => {
        const long = await patch({ rankedItems: [item(1, { note: 'n'.repeat(201) })] })
        expect(long.status).toBe(400)
        const bad = await patch({ rankedItems: [item(1, { note: { a: 1 } })] })
        expect(bad.status).toBe(400)
    })

    it('rejects an item without a real movie or show', async () => {
        expect((await patch({ rankedItems: [{ position: 1, content: { id: 'x' } }] })).status).toBe(
            400
        )
    })

    it('needs a strict boolean for isPublic and a valid title and itemCount', async () => {
        expect((await patch({ isPublic: 'false' })).status).toBe(400)
        expect((await patch({ isPublic: 0 })).status).toBe(400)
        expect((await patch({ title: 'abc' })).status).toBe(400)
        expect((await patch({ itemCount: 100000 })).status).toBe(400)
        expect((await patch({ isPublic: false, title: 'A fine new title' })).status).toBe(200)
        const r = (await getRanking(rankingId))!
        expect(r.isPublic).toBe(false)
        expect(r.title).toBe('A fine new title')
    })

    it('stores the position order of the items sent', async () => {
        await patch({ rankedItems: [item(5), item(6), item(7)] })
        const stored = (await getRanking(rankingId))!
        expect(stored.rankedItems.map((i) => i.position)).toEqual([1, 2, 3])
        expect(stored.contentIds).toEqual([5, 6, 7])
    })

    it('is limited per user, well above ordinary editing', async () => {
        const statuses: number[] = []
        for (let i = 0; i < 61; i++) statuses.push((await patch({ isPublic: true })).status)
        expect(statuses.filter((s) => s === 200)).toHaveLength(60)
        expect(statuses[60]).toBe(429)
    })
})

describe('POST /api/rankings shares the validator', () => {
    it('rejects a non-boolean isPublic and a non-string description', async () => {
        expect((await create({ title: 'Valid title', itemCount: 5, isPublic: 'no' })).status).toBe(
            400
        )
        expect(
            (await create({ title: 'Valid title', itemCount: 5, description: { a: 1 } })).status
        ).toBe(400)
        expect((await create({ title: 'Valid title', itemCount: 5 })).status).toBe(201)
        expect(
            await db.select().from(rankings).where(eq(rankings.title, 'Valid title'))
        ).toHaveLength(1)
    })
})
