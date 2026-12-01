/**
 * @jest-environment node
 *
 * Final review correctness fixes, against an in-memory libSQL database.
 */

import { readFileSync, readdirSync } from 'fs'
import path from 'path'

import { sql } from 'drizzle-orm'

import { db } from '@/db'
import { profiles, rankingLikes, rankings, users } from '@/db/schema'
import { getPublicProfileUserIds } from '@/db/queries/profileVisibility'
import { getPublicRankings, getRanking, getUserLikedRankings } from '@/db/queries/rankings'

jest.mock('@/auth', () => ({ auth: jest.fn().mockResolvedValue(null) }))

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
    await db
        .insert(users)
        .values(
            ['pub', 'priv', 'noprofile', 'partial'].map((id) => ({ id, email: `${id}@test.dev` }))
        )
    const base = { displayName: 'N', createdAt: 1, updatedAt: 1 }
    await db.insert(profiles).values([
        {
            ...base,
            userId: 'pub',
            visibility: { enablePublicProfile: true },
        },
        {
            ...base,
            userId: 'priv',
            visibility: { enablePublicProfile: false },
        },
        { ...base, userId: 'partial', visibility: null },
    ] as (typeof profiles.$inferInsert)[])
})

describe('author profile visibility (one query for a whole list)', () => {
    it('answers which ids have a public profile', async () => {
        const ids = await getPublicProfileUserIds(['pub', 'priv', 'noprofile', 'partial', 'x'])
        expect([...ids]).toEqual(['pub'])
    })

    it('returns an empty set for no ids', async () => {
        expect((await getPublicProfileUserIds([])).size).toBe(0)
    })

    describe('rankings', () => {
        beforeAll(async () => {
            const row = (id: string, userId: string) => ({
                id,
                userId,
                userName: 'N',
                title: `Title ${id}`,
                rankedItems: [],
                isPublic: true,
                itemCount: 5,
                createdAt: 1,
                updatedAt: 1,
                likes: 0,
                comments: 0,
                views: 0,
                contentIds: [],
                contentTitles: [],
            })
            await db
                .insert(rankings)
                .values([row('r-pub', 'pub'), row('r-priv', 'priv'), row('r-none', 'noprofile')])
        })

        it('flags each author in the public feed', async () => {
            const { data } = await getPublicRankings('recent')
            const byId = Object.fromEntries(data.map((r) => [r.id, r.authorProfilePublic]))
            expect(byId).toEqual({ 'r-pub': true, 'r-priv': false, 'r-none': false })
        })

        it('flags the author on the detail query', async () => {
            expect((await getRanking('r-pub'))?.authorProfilePublic).toBe(true)
            expect((await getRanking('r-priv'))?.authorProfilePublic).toBe(false)
        })

        it('flags the author on the liked list', async () => {
            await db.insert(rankingLikes).values([
                { userId: 'noprofile', rankingId: 'r-pub', createdAt: 1 },
                { userId: 'noprofile', rankingId: 'r-priv', createdAt: 2 },
            ] as (typeof rankingLikes.$inferInsert)[])
            const { data } = await getUserLikedRankings('noprofile')
            expect(data.map((r) => [r.id, r.authorProfilePublic])).toEqual([
                ['r-priv', false],
                ['r-pub', true],
            ])
        })
    })
})
