/**
 * @jest-environment node
 *
 * PATCH /api/polls/[id] applies the same checks as create. Real in-memory
 * libSQL and the real route.
 */

import { readFileSync, readdirSync } from 'fs'
import path from 'path'

import { sql } from 'drizzle-orm'
import { NextRequest } from 'next/server'

import { auth } from '@/auth'
import { db } from '@/db'
import { createPoll, getPollByIdWithVote } from '@/db/queries/polls'
import { polls, rateLimits, users } from '@/db/schema'

import { PATCH } from '@/app/api/polls/[id]/route'

jest.mock('@/lib/cloudflare/env', () => ({ cloudflareEnv: () => undefined }))

const mockAuth = auth as unknown as jest.Mock
const OWNER = 'poll-owner'
let pollId: string

const patch = (body: unknown) =>
    PATCH(
        new NextRequest(`https://nt.example/api/polls/${pollId}`, {
            method: 'PATCH',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(body),
        }),
        { params: Promise.resolve({ id: pollId }) }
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
    await db.insert(users).values({ id: OWNER, email: 'po@example.com', name: 'Owner' })
})

beforeEach(async () => {
    await db.delete(rateLimits)
    await db.delete(polls)
    pollId = await createPoll({
        userId: OWNER,
        userName: 'Owner',
        userAvatar: null,
        question: 'Best?',
        optionTexts: ['a', 'b'],
        category: 'general',
    })
    mockAuth.mockResolvedValue({
        user: { id: OWNER, email: 'po@example.com', isAdmin: false, signedInAt: Date.now() },
        expires: new Date(Date.now() + 86400000).toISOString(),
    })
})

describe('PATCH /api/polls/[id]', () => {
    it('rejects a category that is not a forum category', async () => {
        expect((await patch({ category: 'bogus' })).status).toBe(400)
        expect((await getPollByIdWithVote(pollId, OWNER))?.category).toBe('general')
    })

    it('rejects more than 10 options', async () => {
        const options = Array.from({ length: 50 }, (_, i) => `option ${i}`)
        expect((await patch({ options })).status).toBe(400)
    })

    it('trims options and caps each at 200 characters', async () => {
        const res = await patch({ options: ['  first  ', 'x'.repeat(5000)] })
        expect(res.status).toBe(200)
        const poll = await getPollByIdWithVote(pollId, OWNER)
        expect(poll?.options[0].text).toBe('first')
        expect(poll?.options[1].text).toHaveLength(200)
    })

    it('does not toggle visibility when the rest of the edit is invalid', async () => {
        const res = await patch({ hidden: true, category: 'bogus' })
        expect(res.status).toBe(400)
        expect((await getPollByIdWithVote(pollId, OWNER))?.isHidden).toBe(false)
    })

    it('still accepts a valid edit', async () => {
        const res = await patch({
            question: 'Better?',
            category: 'movies',
            options: ['x', 'y', 'z'],
        })
        expect(res.status).toBe(200)
        const poll = await getPollByIdWithVote(pollId, OWNER)
        expect(poll).toMatchObject({ question: 'Better?', category: 'movies' })
        expect(poll?.options).toHaveLength(3)
    })
})
