/**
 * Starter community content.
 *
 *   npm run db:seed                 # seed the database in TURSO_DATABASE_URL
 *   npm run db:seed -- --dry-run    # report what would change, write nothing
 *   npm run db:seed -- --replace    # rebuild the house account's content
 *
 * Posts the rankings, threads and polls in scripts/data/starter-community.json
 * from one house account, "NetTrailers Picks". The account has no email
 * address, so nobody can sign in to it. Likes, views, votes and replies all
 * start at zero: there are no invented users and no invented activity.
 *
 * It also removes the old "Demo User" placeholder account and everything
 * attached to its content.
 *
 * Safe to run again: when the house account already exists it changes nothing,
 * because by then visitors may have liked or replied to its posts. `--replace`
 * rebuilds the account anyway and drops those likes and replies.
 *
 * Every row it removes is first copied to .seed-backups/ (not committed).
 */

import './load-env'

import { mkdirSync, readFileSync, writeFileSync } from 'fs'
import { resolve } from 'path'

import { eq, inArray } from 'drizzle-orm'

import { db } from '../db'
import {
    commentLikes,
    pollVotes,
    polls,
    profiles,
    rankingComments,
    rankingLikes,
    rankings,
    replyLikes,
    threadLikes,
    threadReplies,
    threads,
    userPreferences,
    users,
} from '../db/schema'
import type { ForumCategory } from '../types/forum'
import type { ProfileVisibility } from '../types/profile'
import type { RankedItem } from '../types/rankings'
import { defaultAuthSession } from '../types/shared'
import type { Content } from '../typings'

const LEGACY_DEMO_USER_ID = 'demo-seed-user'

/**
 * The house account shows everything it posts. This is saved on its profile row, so it does
 * not depend on what a new account's default is.
 */
const HOUSE_VISIBILITY: ProfileVisibility = {
    enablePublicProfile: true,
    showLikedContent: true,
    showWatchHistory: true,
    showRankings: true,
    showCollections: true,
    showThreads: true,
    showThreadsVoted: true,
    showPollsCreated: true,
    showPollsVoted: true,
}

interface StarterCommunity {
    account: { id: string; displayName: string; username: string; description: string }
    rankings: {
        title: string
        description: string
        items: { content: Content; note: string }[]
    }[]
    threads: { title: string; category: ForumCategory; isPinned: boolean; content: string }[]
    polls: { question: string; category: ForumCategory; options: string[] }[]
}

const data = JSON.parse(
    readFileSync(resolve(__dirname, 'data/starter-community.json'), 'utf-8')
) as StarterCommunity

const dryRun = process.argv.includes('--dry-run')
const replace = process.argv.includes('--replace')

/** Everything one account posted, plus what other people attached to it. */
async function collectAccountRows(userId: string) {
    const userRows = await db.select().from(users).where(eq(users.id, userId))
    const profileRows = await db.select().from(profiles).where(eq(profiles.userId, userId))
    const preferenceRows = await db
        .select()
        .from(userPreferences)
        .where(eq(userPreferences.userId, userId))
    const rankingRows = await db.select().from(rankings).where(eq(rankings.userId, userId))
    const threadRows = await db.select().from(threads).where(eq(threads.userId, userId))
    const pollRows = await db.select().from(polls).where(eq(polls.userId, userId))

    const rankingIds = rankingRows.map((r) => r.id)
    const threadIds = threadRows.map((t) => t.id)
    const pollIds = pollRows.map((p) => p.id)

    const rankingCommentRows = rankingIds.length
        ? await db
              .select()
              .from(rankingComments)
              .where(inArray(rankingComments.rankingId, rankingIds))
        : []
    const rankingLikeRows = rankingIds.length
        ? await db.select().from(rankingLikes).where(inArray(rankingLikes.rankingId, rankingIds))
        : []
    const commentIds = rankingCommentRows.map((c) => c.id)
    const commentLikeRows = commentIds.length
        ? await db.select().from(commentLikes).where(inArray(commentLikes.commentId, commentIds))
        : []
    const threadReplyRows = threadIds.length
        ? await db.select().from(threadReplies).where(inArray(threadReplies.threadId, threadIds))
        : []
    const threadLikeRows = threadIds.length
        ? await db.select().from(threadLikes).where(inArray(threadLikes.threadId, threadIds))
        : []
    const replyIds = threadReplyRows.map((r) => r.id)
    const replyLikeRows = replyIds.length
        ? await db.select().from(replyLikes).where(inArray(replyLikes.replyId, replyIds))
        : []
    const pollVoteRows = pollIds.length
        ? await db.select().from(pollVotes).where(inArray(pollVotes.pollId, pollIds))
        : []

    return {
        user: userRows,
        profiles: profileRows,
        user_preferences: preferenceRows,
        rankings: rankingRows,
        ranking_comments: rankingCommentRows,
        ranking_likes: rankingLikeRows,
        comment_likes: commentLikeRows,
        threads: threadRows,
        thread_replies: threadReplyRows,
        thread_likes: threadLikeRows,
        reply_likes: replyLikeRows,
        polls: pollRows,
        poll_votes: pollVoteRows,
    }
}

type AccountRows = Awaited<ReturnType<typeof collectAccountRows>>
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0]

function countRows(rows: AccountRows): string {
    const parts = Object.entries(rows)
        .filter(([, list]) => list.length > 0)
        .map(([table, list]) => `${list.length} ${table}`)
    return parts.length ? parts.join(', ') : 'nothing'
}

function hasRows(rows: AccountRows): boolean {
    return Object.values(rows).some((list) => list.length > 0)
}

async function deleteAccountRows(tx: Tx, userId: string, rows: AccountRows) {
    const ids = <T extends { id: string }>(list: T[]) => list.map((row) => row.id)
    const commentIds = ids(rows.ranking_comments)
    const replyIds = ids(rows.thread_replies)
    const rankingIds = ids(rows.rankings)
    const threadIds = ids(rows.threads)
    const pollIds = ids(rows.polls)

    if (commentIds.length)
        await tx.delete(commentLikes).where(inArray(commentLikes.commentId, commentIds))
    if (replyIds.length) await tx.delete(replyLikes).where(inArray(replyLikes.replyId, replyIds))
    if (rankingIds.length) {
        await tx.delete(rankingComments).where(inArray(rankingComments.rankingId, rankingIds))
        await tx.delete(rankingLikes).where(inArray(rankingLikes.rankingId, rankingIds))
    }
    if (threadIds.length) {
        await tx.delete(threadReplies).where(inArray(threadReplies.threadId, threadIds))
        await tx.delete(threadLikes).where(inArray(threadLikes.threadId, threadIds))
    }
    if (pollIds.length) await tx.delete(pollVotes).where(inArray(pollVotes.pollId, pollIds))

    await tx.delete(rankings).where(eq(rankings.userId, userId))
    await tx.delete(threads).where(eq(threads.userId, userId))
    await tx.delete(polls).where(eq(polls.userId, userId))
    await tx.delete(profiles).where(eq(profiles.userId, userId))
    await tx.delete(userPreferences).where(eq(userPreferences.userId, userId))
    await tx.delete(users).where(eq(users.id, userId))
}

async function insertStarterContent(tx: Tx) {
    const { account } = data
    const now = Date.now()
    // The first entry of each list is the newest, so lists sorted by date keep the file's order.
    const minutesAgo = (index: number) => now - index * 60_000

    await tx.insert(users).values({ id: account.id, name: account.displayName })
    await tx.insert(profiles).values({
        userId: account.id,
        displayName: account.displayName,
        username: account.username,
        description: account.description,
        rankingsCount: data.rankings.length,
        isPublic: true,
        visibility: HOUSE_VISIBILITY,
        createdAt: now,
        updatedAt: now,
    })
    await tx.insert(userPreferences).values({
        userId: account.id,
        data: { ...defaultAuthSession.preferences, lastActive: now },
        updatedAt: now,
    })

    for (const [index, ranking] of data.rankings.entries()) {
        const createdAt = minutesAgo(index)
        const rankedItems: RankedItem[] = ranking.items.map((item, position) => ({
            position: position + 1,
            content: item.content,
            note: item.note,
            addedAt: createdAt,
        }))
        await tx.insert(rankings).values({
            userId: account.id,
            userName: account.displayName,
            userUsername: account.username,
            title: ranking.title,
            description: ranking.description,
            rankedItems,
            isPublic: true,
            itemCount: rankedItems.length,
            createdAt,
            updatedAt: createdAt,
            contentIds: ranking.items.map((item) => item.content.id),
            contentTitles: ranking.items.map((item) => {
                const content = item.content as { title?: string; name?: string }
                return content.title ?? content.name ?? ''
            }),
        })
    }

    for (const [index, thread] of data.threads.entries()) {
        const createdAt = minutesAgo(index)
        await tx.insert(threads).values({
            title: thread.title,
            content: thread.content,
            category: thread.category,
            userId: account.id,
            userName: account.displayName,
            isPinned: thread.isPinned,
            createdAt,
            updatedAt: createdAt,
        })
    }

    for (const [index, poll] of data.polls.entries()) {
        await tx.insert(polls).values({
            question: poll.question,
            category: poll.category,
            userId: account.id,
            userName: account.displayName,
            createdAt: minutesAgo(index),
            options: poll.options.map((text, optionIndex) => ({
                id: String.fromCharCode(97 + optionIndex),
                text,
                votes: 0,
                percentage: 0,
            })),
            totalVotes: 0,
        })
    }
}

function writeBackup(backup: Record<string, AccountRows>): string {
    const dir = resolve(process.cwd(), '.seed-backups')
    mkdirSync(dir, { recursive: true })
    const stamp = new Date().toISOString().replace(/[:.]/g, '-')
    const file = resolve(dir, `starter-community-${stamp}.json`)
    writeFileSync(file, JSON.stringify(backup, null, 2))
    return file
}

async function seed() {
    const { account } = data
    const legacy = await collectAccountRows(LEGACY_DEMO_USER_ID)
    const existing = await collectAccountRows(account.id)
    const alreadySeeded = existing.user.length > 0
    const insert = !alreadySeeded || replace

    console.log(`Old demo account (${LEGACY_DEMO_USER_ID}): ${countRows(legacy)}`)
    console.log(`House account (${account.id}): ${countRows(existing)}`)
    if (alreadySeeded && !replace) {
        console.log('The house account is already there, so its content stays as it is.')
        console.log('Pass --replace to rebuild it (drops likes, votes and replies on its posts).')
    }
    const plan = insert
        ? `${data.rankings.length} rankings, ${data.threads.length} threads, ${data.polls.length} polls`
        : 'nothing'
    console.log(`To insert: ${plan}`)

    const backup: Record<string, AccountRows> = {}
    if (hasRows(legacy)) backup[LEGACY_DEMO_USER_ID] = legacy
    if (replace && hasRows(existing)) backup[account.id] = existing
    const removes = Object.keys(backup)

    // A house account seeded before its visibility was saved explicitly: save it now. This
    // touches one column of its profile row and nothing visitors have added.
    const saved = existing.profiles[0]?.visibility
    const saveVisibility =
        alreadySeeded &&
        !replace &&
        JSON.stringify(saved ?? null) !== JSON.stringify(HOUSE_VISIBILITY)
    if (saveVisibility) console.log('To update: the house profile, so every section is public.')

    if (dryRun) {
        console.log(`Dry run: nothing written. Would remove: ${removes.join(', ') || 'nothing'}.`)
        return
    }
    if (saveVisibility) {
        await db
            .update(profiles)
            .set({ visibility: HOUSE_VISIBILITY, updatedAt: Date.now() })
            .where(eq(profiles.userId, account.id))
        console.log('Updated the house profile.')
    }
    if (!insert && removes.length === 0) {
        if (!saveVisibility) console.log('Nothing to do.')
        return
    }
    if (removes.length) console.log(`Removed rows copied to ${writeBackup(backup)}`)

    await db.transaction(async (tx) => {
        if (backup[LEGACY_DEMO_USER_ID]) await deleteAccountRows(tx, LEGACY_DEMO_USER_ID, legacy)
        if (backup[account.id]) await deleteAccountRows(tx, account.id, existing)
        if (insert) await insertStarterContent(tx)
    })
    console.log(`Done. Removed: ${removes.join(', ') || 'nothing'}. Inserted: ${plan}.`)
}

seed()
    .then(() => process.exit(0))
    .catch((err) => {
        console.error('Seed failed:', err)
        process.exit(1)
    })
