/**
 * @jest-environment node
 *
 * Username availability takes the user from the session and is rate limited;
 * the ranking view counter checks the ranking before it writes anything.
 * Real in-memory libSQL and the real routes.
 */

import { readFileSync, readdirSync } from 'fs'
import path from 'path'

import { eq, like, sql } from 'drizzle-orm'
import { NextRequest } from 'next/server'

import { auth } from '@/auth'
import { db } from '@/db'
import { profiles, rankings, rateLimits, users } from '@/db/schema'

import { GET as availabilityGET } from '@/app/api/profiles/username-availability/route'
import { POST as viewPOST } from '@/app/api/rankings/[id]/view/route'

jest.mock('@/lib/cloudflare/env', () => ({ cloudflareEnv: () => undefined }))

const mockAuth = auth as unknown as jest.Mock
const ALICE = 'alice-id'
const BOB = 'bob-id'

const signIn = (id: string | null) =>
    mockAuth.mockResolvedValue(
        id
            ? {
                  user: { id, email: `${id}@example.com`, isAdmin: false, signedInAt: Date.now() },
                  expires: new Date(Date.now() + 86400000).toISOString(),
              }
            : null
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
    await db.insert(users).values([
        { id: ALICE, email: 'a@example.com', name: 'Alice' },
        { id: BOB, email: 'b@example.com', name: 'Bob' },
    ])
    await db.insert(profiles).values({
        userId: ALICE,
        displayName: 'Alice',
        username: 'alice_w',
        createdAt: 1,
        updatedAt: 1,
    })
})

beforeEach(async () => {
    await db.delete(rateLimits)
    signIn(null)
})

describe('GET /api/profiles/username-availability', () => {
    const check = (qs: string) =>
        availabilityGET(
            new NextRequest(`https://nt.example/api/profiles/username-availability?${qs}`)
        )

    it('ignores a currentUserId query parameter', async () => {
        signIn(BOB)
        const body = await (await check(`username=alice_w&currentUserId=${ALICE}`)).json()
        expect(body.available).toBe(false)
    })

    it('treats the session user own username as available', async () => {
        signIn(ALICE)
        const body = await (await check('username=alice_w')).json()
        expect(body.available).toBe(true)
    })

    it('is rate limited per caller', async () => {
        signIn(BOB)
        const statuses: number[] = []
        for (let i = 0; i < 31; i++) statuses.push((await check(`username=name${i}abc`)).status)
        expect(statuses.slice(0, 30).every((s) => s === 200)).toBe(true)
        expect(statuses[30]).toBe(429)
    })
})

describe('POST /api/rankings/[id]/view', () => {
    const view = (id: string) =>
        viewPOST(
            new NextRequest(`https://nt.example/api/rankings/${id}/view`, { method: 'POST' }),
            {
                params: Promise.resolve({ id }),
            }
        )
    const viewRows = () => db.select().from(rateLimits).where(like(rateLimits.key, 'view:%'))

    async function makeRanking(isPublic: boolean) {
        await db.delete(rankings)
        const [r] = await db
            .insert(rankings)
            .values({
                userId: ALICE,
                userName: 'Alice',
                title: 'A ranking',
                rankedItems: [],
                isPublic,
                itemCount: 3,
                createdAt: 1,
                updatedAt: 1,
                contentIds: [],
                contentTitles: [],
            })
            .returning()
        return r.id
    }

    it('writes nothing for a ranking that does not exist', async () => {
        const res = await view('does-not-exist')
        expect(res.status).toBe(404)
        expect(await viewRows()).toHaveLength(0)
    })

    it('writes nothing for a private ranking the viewer cannot see', async () => {
        const id = await makeRanking(false)
        signIn(BOB)
        expect((await view(id)).status).toBe(404)
        expect(await viewRows()).toHaveLength(0)
        const [r] = await db.select().from(rankings).where(eq(rankings.id, id))
        expect(r.views).toBe(0)
    })

    it('counts a view of a public ranking once per viewer', async () => {
        const id = await makeRanking(true)
        signIn(BOB)
        expect((await view(id)).status).toBe(200)
        expect((await view(id)).status).toBe(200)
        const [r] = await db.select().from(rankings).where(eq(rankings.id, id))
        expect(r.views).toBe(1)
    })
})
