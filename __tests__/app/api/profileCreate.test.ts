/**
 * @jest-environment node
 *
 * A new account has no profile row. The first save from the profile settings
 * (PATCH /api/profiles/[userId]) must create it, or every later save changes
 * nothing while answering success. Real in-memory libSQL and the real route.
 */

import { readFileSync, readdirSync } from 'fs'
import path from 'path'

import { eq, sql } from 'drizzle-orm'
import { NextRequest } from 'next/server'

import { auth } from '@/auth'
import { db } from '@/db'
import { profiles, rateLimits, users } from '@/db/schema'

import { GET as profileGET, PATCH as profilePATCH } from '@/app/api/profiles/[userId]/route'

jest.mock('@/lib/cloudflare/env', () => ({ cloudflareEnv: () => undefined }))

const mockAuth = auth as unknown as jest.Mock
const ME = 'new-user'
const NAMED = 'named-user'
const OTHER = 'other-user'

const signIn = (id: string, isAdmin = false) =>
    mockAuth.mockResolvedValue({
        user: { id, email: `${id}@example.com`, isAdmin, signedInAt: Date.now() },
        expires: new Date(Date.now() + 86400000).toISOString(),
    })

const patch = (userId: string, body: unknown) =>
    profilePATCH(
        new NextRequest(`https://nt.example/api/profiles/${userId}`, {
            method: 'PATCH',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(body),
        }),
        { params: Promise.resolve({ userId }) }
    )

const get = (userId: string) =>
    profileGET(new NextRequest(`https://nt.example/api/profiles/${userId}`), {
        params: Promise.resolve({ userId }),
    })

const row = async (userId: string) =>
    (await db.select().from(profiles).where(eq(profiles.userId, userId)).limit(1))[0]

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
        { id: ME, email: 'jane.private@example.com' },
        { id: NAMED, email: 'named@example.com', name: 'Named Person', image: 'https://a/b.png' },
        { id: OTHER, email: 'other@example.com', name: 'Other' },
    ])
})

beforeEach(async () => {
    await db.delete(rateLimits)
    await db.delete(profiles)
    signIn(ME)
})

describe('the first save of a new account creates its profile', () => {
    it('saves the visibility it was sent, on top of the private default', async () => {
        const res = await patch(ME, { visibility: { enablePublicProfile: true } })
        expect(res.status).toBe(200)

        const saved = await row(ME)
        expect(saved).toBeDefined()
        expect(saved.visibility).toMatchObject({ enablePublicProfile: true, showRankings: false })

        const body = await res.json()
        expect(body.profile.userId).toBe(ME)
        expect(body.profile.email).toBeUndefined()
    })

    it('keeps the display name it was sent', async () => {
        await patch(ME, { displayName: 'Jane' })
        expect((await row(ME)).displayName).toBe('Jane')
    })

    it('never makes a name out of the email address', async () => {
        await patch(ME, { description: 'Hello' })
        const saved = await row(ME)
        expect(saved.displayName).toBe('User')
        expect(saved.description).toBe('Hello')
        expect(JSON.stringify(saved.avatarUrl)).not.toContain('jane')
    })

    it('starts from the account name and picture when there are any', async () => {
        signIn(NAMED)
        await patch(NAMED, { description: 'Hi' })
        const saved = await row(NAMED)
        expect(saved.displayName).toBe('Named Person')
        expect(saved.avatarUrl).toBe('https://a/b.png')
    })

    it('is then readable by its owner', async () => {
        await patch(ME, { displayName: 'Jane' })
        const res = await get(ME)
        expect(res.status).toBe(200)
        expect((await res.json()).profile.displayName).toBe('Jane')
    })

    it('an admin editing an account that has no profile gets 404, and nothing is made', async () => {
        signIn(OTHER, true)
        const res = await patch(ME, { displayName: 'Changed' })
        expect(res.status).toBe(404)
        expect(await row(ME)).toBeUndefined()
    })
})
