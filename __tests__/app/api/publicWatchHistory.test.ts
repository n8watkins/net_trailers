/**
 * @jest-environment node
 *
 * The public watch history route uses the same visibility decision as the
 * public profile page: it shows history only when the master switch and
 * showWatchHistory are both exactly true. Real in-memory libSQL.
 */

import { readFileSync, readdirSync } from 'fs'
import path from 'path'

import { sql } from 'drizzle-orm'
import { NextRequest } from 'next/server'

import { auth } from '@/auth'
import { db } from '@/db'
import { profiles, users, watchHistory } from '@/db/schema'
import { buildPublicProfilePayload } from '@/lib/publicProfile'

import { GET } from '@/app/api/watch-history/route'

jest.mock('@/lib/cloudflare/env', () => ({ cloudflareEnv: () => undefined }))

const mockAuth = auth as unknown as jest.Mock
const OWNER = 'wh-owner'
const movie = {
    id: 1,
    media_type: 'movie',
    title: 'M',
    poster_path: '/p.jpg',
    backdrop_path: '/b.jpg',
} as never

async function setVisibility(visibility: unknown, isPublic = true) {
    await db.delete(profiles)
    await db.insert(profiles).values({
        userId: OWNER,
        displayName: 'Owner',
        isPublic,
        visibility: visibility as never,
        createdAt: 1,
        updatedAt: 1,
    })
}

const publicHistory = async () => {
    const res = await GET(new NextRequest(`https://nt.example/api/watch-history?userId=${OWNER}`))
    return (await res.json()).history as unknown[]
}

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
    await db.insert(users).values({ id: OWNER, email: 'wh@example.com', name: 'Owner' })
    await db
        .insert(watchHistory)
        .values({ userId: OWNER, contentId: 1, mediaType: 'movie', watchedAt: 5, content: movie })
    mockAuth.mockResolvedValue(null)
})

describe('public watch history visibility', () => {
    const on = { enablePublicProfile: true, showWatchHistory: true }

    it('shows history when both switches are on', async () => {
        await setVisibility(on)
        expect(await publicHistory()).toHaveLength(1)
    })

    it.each([
        ['no visibility saved', null],
        ['showWatchHistory missing', { enablePublicProfile: true }],
        ['showWatchHistory null', { enablePublicProfile: true, showWatchHistory: null }],
        ['showWatchHistory a string', { enablePublicProfile: true, showWatchHistory: 'yes' }],
        ['showWatchHistory off', { enablePublicProfile: true, showWatchHistory: false }],
        ['master switch missing', { showWatchHistory: true }],
        ['master switch null', { enablePublicProfile: null, showWatchHistory: true }],
        ['master switch off', { enablePublicProfile: false, showWatchHistory: true }],
        ['visibility not an object', 'public'],
    ])('hides history when %s', async (_name, visibility) => {
        await setVisibility(visibility)
        expect(await publicHistory()).toHaveLength(0)
    })

    it('hides history for a user with no profile row', async () => {
        await db.delete(profiles)
        expect(await publicHistory()).toHaveLength(0)
    })

    it('agrees with the public profile page on the same rows', async () => {
        for (const visibility of [on, { enablePublicProfile: true, showWatchHistory: null }]) {
            await setVisibility(visibility)
            const payload = await buildPublicProfilePayload(OWNER)
            const page = payload?.watchHistoryPreview ?? []
            expect(page.length > 0).toBe((await publicHistory()).length > 0)
        }
    })
})
