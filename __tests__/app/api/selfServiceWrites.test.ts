/**
 * @jest-environment node
 *
 * Self-service write routes bound and type-check their input, and the comment
 * like route refuses a comment the caller cannot see. Real in-memory libSQL and
 * the real routes.
 */

import { readFileSync, readdirSync } from 'fs'
import path from 'path'

import { eq, sql } from 'drizzle-orm'
import { NextRequest } from 'next/server'

import { auth } from '@/auth'
import { db } from '@/db'
import {
    commentLikes,
    interactions,
    notifications,
    profiles,
    rankingComments,
    rankings,
    rateLimits,
    users,
} from '@/db/schema'

import { POST as duplicatePOST } from '@/app/api/collections/duplicate/route'
import { POST as interactionsPOST } from '@/app/api/interactions/route'
import { POST as notificationsPOST } from '@/app/api/notifications/create/route'
import { PATCH as profilePATCH } from '@/app/api/profiles/[userId]/route'
import { POST as likePOST } from '@/app/api/rankings/comments/[commentId]/like/route'

jest.mock('nanoid', () => ({ nanoid: () => 'collection-id' }))
jest.mock('@/lib/cloudflare/env', () => ({ cloudflareEnv: () => undefined }))

const mockAuth = auth as unknown as jest.Mock
const ME = 'me-user'
const OTHER = 'other-user'

const signIn = (id: string) =>
    mockAuth.mockResolvedValue({
        user: { id, email: `${id}@example.com`, isAdmin: false, signedInAt: Date.now() },
        expires: new Date(Date.now() + 86400000).toISOString(),
    })

const req = (url: string, method: string, body?: unknown) =>
    new NextRequest(`https://nt.example${url}`, {
        method,
        headers: { 'content-type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
    })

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
    await db.insert(users).values([
        { id: ME, email: 'me@example.com', name: 'Me' },
        { id: OTHER, email: 'other@example.com', name: 'Other' },
    ])
})

beforeEach(async () => {
    await db.delete(rateLimits)
    await db.delete(profiles)
    await db.insert(profiles).values({
        userId: ME,
        displayName: 'Me',
        createdAt: 1,
        updatedAt: 1,
    })
    signIn(ME)
})

describe('PATCH /api/profiles/[userId]', () => {
    const patch = (body: unknown) =>
        profilePATCH(req(`/api/profiles/${ME}`, 'PATCH', body), {
            params: Promise.resolve({ userId: ME }),
        })

    it.each([
        ['a non-string displayName', { displayName: 42 }],
        ['a non-string description', { description: { a: 1 } }],
        ['favoriteGenres as a string', { favoriteGenres: 'abcdefghijkl' }],
        ['favoriteGenres with non-strings', { favoriteGenres: [1, 2] }],
        ['an unknown avatarSource', { avatarSource: 'https://evil.example/x.png' }],
        ['a non-boolean visibility value', { visibility: { showRankings: 'yes' } }],
        ['visibility that is not an object', { visibility: 'all' }],
        ['a non-boolean isPublic', { isPublic: 'true' }],
        ['a non-string username', { username: 5 }],
    ])('answers 400 for %s', async (_name, body) => {
        const res = await patch(body)
        expect(res.status).toBe(400)
    })

    it('keeps only known visibility keys and a valid avatarSource', async () => {
        const res = await patch({
            visibility: { showRankings: true, injected: 'x'.repeat(1000) },
            avatarSource: 'custom',
            favoriteGenres: ['action'],
            displayName: 'Mia',
        })
        expect(res.status).toBe(200)
        const [row] = await db.select().from(profiles).where(eq(profiles.userId, ME))
        expect(row.avatarSource).toBe('custom')
        expect(row.displayName).toBe('Mia')
        expect(row.favoriteGenres).toEqual(['action'])
        expect(row.visibility).toMatchObject({ showRankings: true })
        expect(JSON.stringify(row.visibility)).not.toContain('injected')
    })
})

describe('POST /api/interactions', () => {
    const post = (body: unknown) => interactionsPOST(req('/api/interactions', 'POST', body))
    const base = { contentId: 5, mediaType: 'movie', interactionType: 'like' }

    it('rejects an interactionType that is not known', async () => {
        expect((await post({ ...base, interactionType: 'x'.repeat(5000) })).status).toBe(400)
        expect((await post({ ...base, interactionType: 'toString' })).status).toBe(400)
        expect(await db.select().from(interactions)).toHaveLength(0)
    })

    it('bounds source and genreIds and still records a normal one', async () => {
        const res = await post({
            ...base,
            source: 's'.repeat(5000),
            genreIds: Array.from({ length: 500 }, (_, i) => i + 1),
        })
        expect(res.status).toBe(201)
        const [row] = await db.select().from(interactions)
        expect(row.source!.length).toBeLessThanOrEqual(50)
        expect(row.genreIds!.length).toBeLessThanOrEqual(20)
    })
})

describe('POST /api/collections/duplicate', () => {
    const post = (body: unknown) => duplicatePOST(req('/api/collections/duplicate', 'POST', body))
    const title = (id: number) => ({ id, media_type: 'movie', title: `M${id}` })

    it('rejects more titles than a collection may hold', async () => {
        const items = Array.from({ length: 501 }, (_, i) => title(i + 1))
        expect((await post({ name: 'Big', items })).status).toBe(400)
    })

    it('rejects items that are not movies or shows', async () => {
        expect((await post({ name: 'Bad', items: ['x', 5, null] })).status).toBe(400)
    })

    it('copies a normal collection', async () => {
        const res = await post({ name: 'Mine', items: [title(1), title(2)] })
        expect(res.status).toBe(200)
        expect((await res.json()).collection.items).toHaveLength(2)
    })
})

describe('POST /api/notifications/create', () => {
    const post = (body: unknown) =>
        notificationsPOST(req('/api/notifications/create', 'POST', body))
    const base = { type: 'system', title: 'Hi', message: 'There' }

    it('bounds title and message', async () => {
        const res = await post({ ...base, title: 't'.repeat(5000), message: 'm'.repeat(50000) })
        expect(res.status).toBe(201)
        const [row] = await db.select().from(notifications)
        expect(row.title.length).toBeLessThanOrEqual(120)
        expect(row.message.length).toBeLessThanOrEqual(500)
    })

    it.each([
        ['an imageUrl that is not https', { imageUrl: 'javascript:alert(1)' }],
        ['an imageUrl that is far too long', { imageUrl: `https://a.example/${'x'.repeat(3000)}` }],
        ['an expiresIn of a million days', { expiresIn: 1_000_000 }],
        ['a negative expiresIn', { expiresIn: -4 }],
        ['a fractional expiresIn', { expiresIn: 1.5 }],
    ])('answers 400 for %s', async (_name, extra) => {
        expect((await post({ ...base, ...extra })).status).toBe(400)
    })

    it('accepts a TMDB-style image and a sensible expiry', async () => {
        const res = await post({
            ...base,
            imageUrl: 'https://image.tmdb.org/t/p/w185/abc.jpg',
            expiresIn: 7,
        })
        expect(res.status).toBe(201)
    })
})

describe('POST /api/rankings/comments/[commentId]/like', () => {
    const like = (commentId: string) =>
        likePOST(req(`/api/rankings/comments/${commentId}/like`, 'POST'), {
            params: Promise.resolve({ commentId }),
        })

    async function makeComment(isPublic: boolean) {
        await db.delete(commentLikes)
        await db.delete(rankingComments)
        await db.delete(rankings)
        const [ranking] = await db
            .insert(rankings)
            .values({
                userId: OTHER,
                userName: 'Other',
                title: 'Private list',
                rankedItems: [],
                isPublic,
                itemCount: 3,
                createdAt: 1,
                updatedAt: 1,
                contentIds: [],
                contentTitles: [],
            })
            .returning()
        const [comment] = await db
            .insert(rankingComments)
            .values({ rankingId: ranking.id, userId: OTHER, text: 'hello', createdAt: 1 })
            .returning()
        return comment.id
    }

    it('answers 404 for a comment that does not exist', async () => {
        const res = await like('no-such-comment')
        expect(res.status).toBe(404)
        expect(await db.select().from(commentLikes)).toHaveLength(0)
    })

    it('answers 404 for a comment on a private ranking of someone else', async () => {
        const id = await makeComment(false)
        expect((await like(id)).status).toBe(404)
        expect(await db.select().from(commentLikes)).toHaveLength(0)
    })

    it('likes a comment on a public ranking', async () => {
        const id = await makeComment(true)
        const res = await like(id)
        expect(res.status).toBe(200)
        expect((await res.json()).added).toBe(true)
    })
})
