/**
 * @jest-environment node
 *
 * Security hardening: query-layer behaviour against an in-memory libSQL database.
 */

import { readFileSync, readdirSync } from 'fs'
import path from 'path'

import { eq, sql } from 'drizzle-orm'

import { db } from '@/db'
import { polls, profiles, rankings, shares, userPreferences, users } from '@/db/schema'
import { canSeePoll, castVote, listPollsByUser } from '@/db/queries/polls'
import { createComment, getRankingComments } from '@/db/queries/rankingComments'
import { canViewRanking, createRanking, likeRanking, updateRanking } from '@/db/queries/rankings'
import { getSharedCollectionData } from '@/db/queries/shares'
import { batchEnsureUnsubscribeTokens } from '@/lib/email/unsubscribe-token'
import { buildPublicProfilePayload } from '@/lib/publicProfile'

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
    await db.insert(users).values([
        { id: 'owner', email: 'owner@test.dev' },
        { id: 'other', email: 'other@test.dev' },
    ])
})

describe('public profile switched off', () => {
    beforeAll(async () => {
        await db.insert(profiles).values({
            userId: 'owner',
            displayName: 'Owner Name',
            description: 'secret bio',
            createdAt: 1,
            updatedAt: 1,
            visibility: { enablePublicProfile: false },
        } as typeof profiles.$inferInsert)
    })

    it('is not found for a visitor', async () => {
        expect(await buildPublicProfilePayload('owner')).toBeNull()
        expect(await buildPublicProfilePayload('owner', async () => false)).toBeNull()
    })

    it('is still shown to the owner or an admin', async () => {
        const payload = await buildPublicProfilePayload('owner', async () => true)
        expect(payload?.profile.displayName).toBe('Owner Name')
        expect(payload?.profile.userId).toBe('owner')
    })
})

describe('hidden polls', () => {
    beforeAll(async () => {
        const base = {
            category: 'general',
            userId: 'owner',
            createdAt: 1,
            options: [
                { id: 'option-0', text: 'a', votes: 0, percentage: 0 },
                { id: 'option-1', text: 'b', votes: 0, percentage: 0 },
            ],
        }
        await db.insert(polls).values([
            { ...base, id: 'poll-open', question: 'open?' },
            { ...base, id: 'poll-hidden', question: 'hidden?', isHidden: true },
        ])
    })

    it('canSeePoll lets only the owner and admins see a hidden poll', () => {
        const hidden = { isHidden: true, userId: 'owner' }
        expect(canSeePoll(hidden, null)).toBe(false)
        expect(canSeePoll(hidden, 'other')).toBe(false)
        expect(canSeePoll(hidden, 'owner')).toBe(true)
        expect(canSeePoll(hidden, 'other', true)).toBe(true)
        expect(canSeePoll({ isHidden: false, userId: 'owner' }, null)).toBe(true)
    })

    it('the user list filters hidden polls for other viewers', async () => {
        const visitor = await listPollsByUser('owner', null)
        expect(visitor.map((p) => p.id)).toEqual(['poll-open'])
        const owner = await listPollsByUser('owner', 'owner')
        expect(owner.map((p) => p.id).sort()).toEqual(['poll-hidden', 'poll-open'])
    })

    it('refuses a vote on a hidden poll', async () => {
        await expect(castVote('poll-hidden', 'other', ['option-0'])).rejects.toThrow(
            'Poll not found'
        )
        await expect(castVote('poll-open', 'other', ['option-0'])).resolves.toBeDefined()
    })
})

describe('ranking access', () => {
    let privateId = ''
    let publicId = ''
    let otherPublicId = ''

    beforeAll(async () => {
        privateId = (
            await createRanking('owner', 'Owner', undefined, undefined, {
                title: 'A private ranking',
                isPublic: false,
                itemCount: 3,
            })
        ).id
        publicId = (
            await createRanking('owner', 'Owner', undefined, undefined, {
                title: 'A public ranking',
                isPublic: true,
                itemCount: 3,
            })
        ).id
        otherPublicId = (
            await createRanking('other', 'Other', undefined, undefined, {
                title: 'Another public ranking',
                isPublic: true,
                itemCount: 3,
            })
        ).id
    })

    it('canViewRanking hides missing and private rankings from others', async () => {
        expect(await canViewRanking('nope', 'owner')).toBe(false)
        expect(await canViewRanking(privateId, null)).toBe(false)
        expect(await canViewRanking(privateId, 'other')).toBe(false)
        expect(await canViewRanking(privateId, 'owner')).toBe(true)
        expect(await canViewRanking(publicId, null)).toBe(true)
    })

    it('refuses comments and likes on a missing or private ranking', async () => {
        const req = { rankingId: privateId, type: 'ranking' as const, text: 'hi' }
        await expect(createComment('other', 'Other', undefined, req)).rejects.toThrow('not found')
        await expect(
            createComment('other', 'Other', undefined, { ...req, rankingId: 'nope' })
        ).rejects.toThrow('not found')
        await expect(likeRanking('other', privateId)).rejects.toThrow('not found')
        await expect(likeRanking('other', 'nope')).rejects.toThrow('not found')
        await expect(createComment('owner', 'Owner', undefined, req)).resolves.toBeDefined()
        await expect(likeRanking('owner', privateId)).resolves.toBe(true)
    })

    it('a reply parent must belong to the same ranking', async () => {
        const parent = await createComment('other', 'Other', undefined, {
            rankingId: otherPublicId,
            type: 'ranking',
            text: 'parent',
        })
        await expect(
            createComment('owner', 'Owner', undefined, {
                rankingId: publicId,
                type: 'ranking',
                text: 'reply',
                parentCommentId: parent.id,
            })
        ).rejects.toThrow('not found')
        await expect(
            createComment('owner', 'Owner', undefined, {
                rankingId: otherPublicId,
                type: 'ranking',
                text: 'reply',
                parentCommentId: parent.id,
            })
        ).resolves.toBeDefined()
        expect((await getRankingComments(otherPublicId)).data).toHaveLength(1)
    })

    it('caps the title and description on update', async () => {
        await updateRanking('owner', publicId, {
            id: publicId,
            title: 'x'.repeat(500),
            description: 'y'.repeat(2000),
        })
        const [row] = await db.select().from(rankings).where(eq(rankings.id, publicId))
        expect(row.title).toHaveLength(100)
        expect(row.description).toHaveLength(500)
    })
})

describe('share owner name', () => {
    const snapshotShare = (id: string, userId: string) => ({
        id,
        collectionId: 'c1',
        userId,
        collectionName: 'Mine',
        itemCount: 0,
        createdAt: 1,
        isActive: true,
        viewCount: 0,
        allowDuplicates: true,
        settings: { showOwnerName: true } as never,
        snapshot: { items: [], collection: {} as never },
    })

    it('never falls back to the email address', async () => {
        await db.insert(shares).values(snapshotShare('share-aaaa1', 'owner'))
        const data = await getSharedCollectionData('share-aaaa1')
        expect(data?.ownerName).toBe('Owner Name')

        await db.delete(profiles).where(eq(profiles.userId, 'owner'))
        const noName = await getSharedCollectionData('share-aaaa1')
        expect(noName?.ownerName).toBe('Anonymous')
        expect(JSON.stringify(noName)).not.toContain('@test.dev')
    })
})

describe('unsubscribe token lookup', () => {
    it('finds a token with json_extract and reads only the requested users', async () => {
        const tokens = await batchEnsureUnsubscribeTokens(['owner'])
        const token = tokens.get('owner')!
        const [match] = await db
            .select({ userId: userPreferences.userId })
            .from(userPreferences)
            .where(sql`json_extract(${userPreferences.data}, '$.unsubscribeToken') = ${token}`)
            .limit(1)
        expect(match?.userId).toBe('owner')
        const none = await db
            .select({ userId: userPreferences.userId })
            .from(userPreferences)
            .where(sql`json_extract(${userPreferences.data}, '$.unsubscribeToken') = ${'nope'}`)
        expect(none).toHaveLength(0)
    })
})
