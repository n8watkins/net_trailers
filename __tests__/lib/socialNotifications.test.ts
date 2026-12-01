/**
 * @jest-environment node
 *
 * In-app notifications for likes, comments and replies, against an in-memory
 * libSQL database with the real migrations and the real query modules.
 */

import { readFileSync, readdirSync } from 'fs'
import path from 'path'

import { sql } from 'drizzle-orm'

import { db } from '@/db'
import { listNotifications } from '@/db/queries/notifications'
import { createComment } from '@/db/queries/rankingComments'
import { likeRanking, unlikeRanking } from '@/db/queries/rankings'
import { createReply, createThread, likeReply, likeThread } from '@/db/queries/threads'
import { loadUserPreferences, saveUserPreferences } from '@/db/queries/userPreferences'
import { notifications, profiles, rankings, users } from '@/db/schema'
import {
    notifyRankingComment,
    notifyRankingLike,
    notifyReplyLike,
    notifyThreadLike,
    notifyThreadReply,
} from '@/lib/socialNotifications'

jest.mock('@/db/queries/notifications', () => {
    const actual = jest.requireActual('@/db/queries/notifications')
    return { ...actual, createNotificationOnce: jest.fn(actual.createNotificationOnce) }
})
// eslint-disable-next-line @typescript-eslint/no-require-imports
const notificationQueries = require('@/db/queries/notifications') as {
    createNotificationOnce: jest.Mock
}

const OWNER = 'owner'
const ACTOR = 'actor'
const OTHER = 'other'

async function inbox(userId: string) {
    return listNotifications(userId, 100)
}

async function setSwitches(
    userId: string,
    notificationPrefs: { inApp?: boolean; social?: boolean } | null
) {
    const prefs = await loadUserPreferences(userId)
    await saveUserPreferences(userId, {
        ...prefs,
        notifications: {
            ...prefs.notifications!,
            ...(notificationPrefs?.inApp !== undefined && { inApp: notificationPrefs.inApp }),
            types: {
                ...prefs.notifications!.types,
                ...(notificationPrefs?.social !== undefined && {
                    social: notificationPrefs.social,
                }),
            },
        },
    })
}

let rankingId: string
let threadId: string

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
        { id: OWNER, email: 'owner@example.com', name: 'Olive' },
        // No display name, a username on the profile: the username is shown.
        { id: ACTOR, email: 'actor@example.com' },
        // Only an email address as a name: never shown.
        { id: OTHER, email: 'other@example.com', name: 'other@example.com' },
    ])
    await db
        .insert(profiles)
        .values({ userId: ACTOR, username: 'actorfan', createdAt: 1, updatedAt: 1 })
})

beforeEach(async () => {
    await db.delete(notifications)
    await setSwitches(OWNER, { inApp: true, social: true })
    await setSwitches(ACTOR, { inApp: true, social: true })
    await setSwitches(OTHER, { inApp: true, social: true })
    notificationQueries.createNotificationOnce.mockClear()
    const [ranking] = await db
        .insert(rankings)
        .values({
            userId: OWNER,
            title: 'Top 10 Thrillers',
            rankedItems: [],
            isPublic: true,
            createdAt: Date.now(),
            updatedAt: Date.now(),
        })
        .returning({ id: rankings.id })
    rankingId = ranking.id
    const thread = await createThread({
        title: 'Best slow burns?',
        content: 'Looking for tips',
        category: 'general',
        userId: OWNER,
        userName: 'Olive',
        userAvatar: null,
    })
    threadId = thread.id
})

afterEach(async () => {
    await db.delete(rankings)
})

describe('ranking like', () => {
    it('notifies the owner once, by username, with a link to the ranking', async () => {
        expect(await likeRanking(ACTOR, rankingId)).toBe(true)
        expect(await notifyRankingLike(ACTOR, rankingId)).toBe(1)
        const [n, ...rest] = await inbox(OWNER)
        expect(rest).toHaveLength(0)
        expect(n).toMatchObject({
            type: 'ranking_like',
            userId: OWNER,
            isRead: false,
            title: 'Top 10 Thrillers',
            message: 'actorfan liked your ranking',
            actionUrl: `/rankings/${rankingId}`,
            rankingId,
            likerNames: ['actorfan'],
        })
        expect(JSON.stringify(n)).not.toContain('@')
    })

    it('does not notify for your own like', async () => {
        expect(await notifyRankingLike(OWNER, rankingId)).toBe(0)
        expect(await inbox(OWNER)).toHaveLength(0)
    })

    it('does not make a second one when the like is removed and added again', async () => {
        await likeRanking(ACTOR, rankingId)
        await notifyRankingLike(ACTOR, rankingId)
        await unlikeRanking(ACTOR, rankingId)
        await likeRanking(ACTOR, rankingId)
        expect(await notifyRankingLike(ACTOR, rankingId)).toBe(0)
        expect(await inbox(OWNER)).toHaveLength(1)
    })

    it('does not make a duplicate when two requests arrive together', async () => {
        await Promise.all([
            notifyRankingLike(ACTOR, rankingId),
            notifyRankingLike(ACTOR, rankingId),
        ])
        expect(await inbox(OWNER)).toHaveLength(1)
    })

    it('uses a name, not an email address, when the account has only an email', async () => {
        await notifyRankingLike(OTHER, rankingId)
        const [n] = await inbox(OWNER)
        expect(n.message).toBe('Someone liked your ranking')
    })

    it('does nothing when the owner turned the type or in-app off', async () => {
        await setSwitches(OWNER, { social: false })
        expect(await notifyRankingLike(ACTOR, rankingId)).toBe(0)
        await setSwitches(OWNER, { social: true, inApp: false })
        expect(await notifyRankingLike(OTHER, rankingId)).toBe(0)
        expect(await inbox(OWNER)).toHaveLength(0)
    })

    it('still notifies people whose saved settings predate the social switch', async () => {
        const prefs = await loadUserPreferences(OWNER)
        const { social: _social, ...types } = prefs.notifications!.types
        void _social
        await saveUserPreferences(OWNER, {
            ...prefs,
            notifications: { ...prefs.notifications!, types },
        })
        expect(await notifyRankingLike(ACTOR, rankingId)).toBe(1)
    })
})

describe('ranking comments', () => {
    const comment = (userId: string, text: string, parentCommentId?: string) =>
        createComment(userId, 'x', undefined, { rankingId, type: 'ranking', text, parentCommentId })

    it('notifies the owner of a comment on their ranking', async () => {
        const c = await comment(ACTOR, 'Great list')
        expect(await notifyRankingComment(ACTOR, c)).toBe(1)
        const [n] = await inbox(OWNER)
        expect(n).toMatchObject({
            type: 'ranking_comment',
            message: 'actorfan commented on your ranking: "Great list"',
            commenterName: 'actorfan',
            commentText: 'Great list',
            actionUrl: `/rankings/${rankingId}`,
        })
    })

    it('notifies the author of the comment being answered, and the owner', async () => {
        const top = await comment(OTHER, 'First!')
        const reply = await comment(ACTOR, 'Agreed', top.id)
        expect(await notifyRankingComment(ACTOR, reply)).toBe(2)
        const [forAuthor] = await inbox(OTHER)
        expect(forAuthor).toMatchObject({
            message: 'actorfan replied to your comment: "Agreed"',
            isReply: true,
            parentCommentText: 'First!',
        })
        const [forOwner] = await inbox(OWNER)
        expect(forOwner.message).toBe('actorfan replied to a comment on your ranking: "Agreed"')
    })

    it('tells one person once when they own both the ranking and the comment', async () => {
        const top = await comment(OWNER, 'My own take')
        const reply = await comment(ACTOR, 'Nice', top.id)
        expect(await notifyRankingComment(ACTOR, reply)).toBe(1)
        expect(await inbox(OWNER)).toHaveLength(1)
    })

    it('does not notify for your own comments or replies', async () => {
        const mine = await comment(OWNER, 'Thanks all')
        expect(await notifyRankingComment(OWNER, mine)).toBe(0)
        const reply = await comment(OWNER, 'Also', mine.id)
        expect(await notifyRankingComment(OWNER, reply)).toBe(0)
        expect(await inbox(OWNER)).toHaveLength(0)
    })

    it('does not repeat for the same comment', async () => {
        const c = await comment(ACTOR, 'Once')
        await notifyRankingComment(ACTOR, c)
        expect(await notifyRankingComment(ACTOR, c)).toBe(0)
        expect(await inbox(OWNER)).toHaveLength(1)
    })

    it('respects the recipient switches', async () => {
        await setSwitches(OWNER, { social: false })
        const c = await comment(ACTOR, 'Quiet')
        expect(await notifyRankingComment(ACTOR, c)).toBe(0)
        expect(await inbox(OWNER)).toHaveLength(0)
    })
})

describe('forum', () => {
    const reply = (userId: string, content: string, parentReplyId?: string) =>
        createReply({
            threadId,
            userId,
            userName: 'x',
            userAvatar: null,
            content,
            parentReplyId,
        })

    it('notifies the thread owner of a reply', async () => {
        const r = await reply(ACTOR, 'Try Slow Horses')
        expect(await notifyThreadReply(ACTOR, r)).toBe(1)
        const [n] = await inbox(OWNER)
        expect(n).toMatchObject({
            type: 'forum_reply',
            title: 'Best slow burns?',
            message: 'actorfan replied to your thread: "Try Slow Horses"',
            actionUrl: `/community/thread/${threadId}`,
            threadId,
        })
    })

    it('notifies the author of the reply being answered, and the thread owner', async () => {
        const first = await reply(OTHER, 'Severance')
        const second = await reply(ACTOR, 'Yes!', first.id)
        expect(await notifyThreadReply(ACTOR, second)).toBe(2)
        expect((await inbox(OTHER))[0].message).toBe('actorfan replied to your reply: "Yes!"')
        expect((await inbox(OWNER))[0].message).toBe('actorfan replied to your thread: "Yes!"')
    })

    it('does not notify for your own reply', async () => {
        const r = await reply(OWNER, 'Bump')
        expect(await notifyThreadReply(OWNER, r)).toBe(0)
        expect(await inbox(OWNER)).toHaveLength(0)
    })

    it('notifies the owner of a thread like, once, and not for your own like', async () => {
        await likeThread(ACTOR, threadId)
        expect(await notifyThreadLike(ACTOR, threadId)).toBe(1)
        expect(await notifyThreadLike(ACTOR, threadId)).toBe(0)
        expect(await notifyThreadLike(OWNER, threadId)).toBe(0)
        const list = await inbox(OWNER)
        expect(list).toHaveLength(1)
        expect(list[0]).toMatchObject({
            type: 'forum_like',
            message: 'actorfan liked your thread',
            actionUrl: `/community/thread/${threadId}`,
        })
    })

    it('notifies the author of a reply like, once, and not for your own like', async () => {
        const r = await reply(OTHER, 'Severance')
        await likeReply(ACTOR, r.id)
        expect(await notifyReplyLike(ACTOR, r.id)).toBe(1)
        expect(await notifyReplyLike(ACTOR, r.id)).toBe(0)
        expect(await notifyReplyLike(OTHER, r.id)).toBe(0)
        const list = await inbox(OTHER)
        expect(list).toHaveLength(1)
        expect(list[0]).toMatchObject({
            type: 'forum_like',
            message: 'actorfan liked your reply',
            actionUrl: `/community/thread/${threadId}`,
        })
        expect(await inbox(OWNER)).toHaveLength(0)
    })

    it('respects the recipient switches', async () => {
        await setSwitches(OWNER, { inApp: false })
        const r = await reply(ACTOR, 'Hello')
        expect(await notifyThreadReply(ACTOR, r)).toBe(0)
        expect(await notifyThreadLike(ACTOR, threadId)).toBe(0)
        expect(await inbox(OWNER)).toHaveLength(0)
    })
})

describe('failures', () => {
    it('never throw: a failing notification is logged and the caller carries on', async () => {
        const error = jest.spyOn(console, 'error').mockImplementation(() => undefined)
        notificationQueries.createNotificationOnce.mockRejectedValueOnce(new Error('db down'))
        await expect(notifyRankingLike(ACTOR, rankingId)).resolves.toBe(0)
        expect(error).toHaveBeenCalledWith(
            expect.stringContaining('ranking like failed'),
            expect.any(Error)
        )
        // A ranking or thread that does not exist is not an error either.
        await expect(notifyRankingLike(ACTOR, 'missing')).resolves.toBe(0)
        await expect(notifyThreadLike(ACTOR, 'missing')).resolves.toBe(0)
        await expect(notifyReplyLike(ACTOR, 'missing')).resolves.toBe(0)
        error.mockRestore()
    })
})
