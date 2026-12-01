/**
 * @jest-environment node
 *
 * GET /api/polls/user/[userId] follows the same profile visibility as the profile page.
 */

import { readFileSync, readdirSync } from 'fs'
import path from 'path'

import { sql } from 'drizzle-orm'

import { auth } from '@/auth'
import { GET } from '@/app/api/polls/user/[userId]/route'
import { db } from '@/db'
import { polls, profiles, users } from '@/db/schema'

jest.mock('@/auth', () => ({ auth: jest.fn().mockResolvedValue(null) }))

const call = (userId: string) =>
    GET(new Request(`http://localhost/api/polls/user/${userId}`) as never, {
        params: Promise.resolve({ userId }),
    })
const asViewer = (id: string | null, isAdmin = false) =>
    (auth as jest.Mock).mockResolvedValue(id ? { user: { id, isAdmin } } : null)

beforeAll(async () => {
    const migDir = path.join(process.cwd(), 'db/migrations')
    for (const sqlFile of readdirSync(migDir)
        .filter((f) => f.endsWith('.sql'))
        .sort()) {
        const statements = readFileSync(path.join(migDir, sqlFile), 'utf-8')
            .split('--> statement-breakpoint')
            .map((s) => s.trim())
            .filter(Boolean)
        for (const stmt of statements) await db.run(sql.raw(stmt))
    }
    const ids = ['sec-on', 'sec-off', 'prof-off', 'noprofile', 'viewer']
    await db.insert(users).values(ids.map((id) => ({ id, email: `${id}@test.dev` })))
    const base = { displayName: 'N', createdAt: 1, updatedAt: 1 }
    await db.insert(profiles).values([
        {
            ...base,
            userId: 'sec-on',
            visibility: { enablePublicProfile: true, showPollsCreated: true },
        },
        {
            ...base,
            userId: 'sec-off',
            visibility: { enablePublicProfile: true, showPollsCreated: false },
        },
        {
            ...base,
            userId: 'prof-off',
            visibility: { enablePublicProfile: false, showPollsCreated: true },
        },
    ] as (typeof profiles.$inferInsert)[])
    const options = [
        { id: 'option-0', text: 'a', votes: 0, percentage: 0 },
        { id: 'option-1', text: 'b', votes: 0, percentage: 0 },
    ]
    await db.insert(polls).values(
        ['sec-on', 'sec-off', 'prof-off', 'noprofile'].map((userId) => ({
            id: `poll-${userId}`,
            userId,
            question: 'q?',
            category: 'general',
            createdAt: 1,
            options,
        }))
    )
})

afterEach(() => asViewer(null))

describe('GET /api/polls/user/[userId]', () => {
    it('lists the polls when the profile and the section are public', async () => {
        const res = await call('sec-on')
        expect(res.status).toBe(200)
        expect((await res.json()).polls).toHaveLength(1)
    })

    it.each(['sec-off', 'prof-off', 'noprofile'])(
        'hides the polls of %s from a visitor and a signed-in stranger',
        async (id) => {
            expect((await call(id)).status).toBe(404)
            asViewer('viewer')
            expect((await call(id)).status).toBe(404)
        }
    )

    it('still gives the owner and an admin their polls', async () => {
        asViewer('sec-off')
        expect((await (await call('sec-off')).json()).polls).toHaveLength(1)
        asViewer('prof-off')
        expect((await call('prof-off')).status).toBe(200)
        asViewer('viewer', true)
        expect((await call('noprofile')).status).toBe(200)
    })
})
