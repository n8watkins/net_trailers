/**
 * In-app notifications for social activity: likes and comments on rankings,
 * and likes and replies on forum threads.
 *
 * Each `notify*` function is called by the route that performs the action,
 * after the action succeeded and in the same request (a direct database
 * write, never an HTTP call and never from the client). Rules for all of them:
 *  - Never notify someone about their own action.
 *  - The same action never notifies twice. Every notification has a
 *    deterministic id built from the action (the like, or the comment or reply
 *    row), and the id is the primary key, so unliking and liking again, or two
 *    requests at the same moment, create one notification.
 *  - The recipient's switches are respected: the master `notifications.inApp`
 *    and `notifications.types.social`. A missing value means on, so people who
 *    saved their settings before these existed get them.
 *  - Nothing here ever throws. A failure is logged and the like, comment or
 *    reply that triggered it still succeeds.
 *  - The actor is shown by display name or username, never by email address.
 *
 * Notifications are in-app only. The site sends no email about any of this.
 */

import { eq } from 'drizzle-orm'

import { db } from '@/db'
import { createNotificationOnce } from '@/db/queries/notifications'
import { getAuthorIdentity } from '@/db/queries/profiles'
import { getReplyById, getThreadById } from '@/db/queries/threads'
import { rankingComments, rankings, userPreferences } from '@/db/schema'
import type { CreateNotificationRequest } from '@/types/notifications'

/** How much of a comment or reply is quoted in a notification. */
const QUOTE_LENGTH = 140

function quote(text: string): string {
    const oneLine = text.replace(/\s+/g, ' ').trim()
    return oneLine.length > QUOTE_LENGTH ? `${oneLine.slice(0, QUOTE_LENGTH - 3)}...` : oneLine
}

/** The name shown for the person who acted: display name or username, never an email. */
export async function actorDisplayName(userId: string): Promise<string> {
    const identity = await getAuthorIdentity(userId)
    const usable = (name: string | null | undefined) =>
        name && !name.includes('@') && name !== 'User' ? name : null
    return usable(identity.name) ?? usable(identity.username) ?? 'Someone'
}

/**
 * Whether this person wants in-app notifications about likes, comments and
 * replies: the master in-app switch and the social switch, both on unless the
 * saved preferences say off.
 */
export async function wantsSocialNotifications(userId: string): Promise<boolean> {
    const [row] = await db
        .select({ data: userPreferences.data })
        .from(userPreferences)
        .where(eq(userPreferences.userId, userId))
        .limit(1)
    const notifications = row?.data?.notifications
    if (notifications?.inApp === false) return false
    if (notifications?.types?.social === false) return false
    return true
}

/** Create one notification for one recipient, once; false when skipped or already there. */
async function deliver(
    recipientId: string,
    actorId: string,
    id: string,
    request: CreateNotificationRequest
): Promise<boolean> {
    if (recipientId === actorId) return false
    if (!(await wantsSocialNotifications(recipientId))) return false
    return (await createNotificationOnce(recipientId, id, request)) !== null
}

/** Run a notifier, turning any failure into a log line. Returns how many notifications it made. */
async function safely(label: string, run: () => Promise<number>): Promise<number> {
    try {
        return await run()
    } catch (error) {
        console.error(`[socialNotifications] ${label} failed:`, error)
        return 0
    }
}

/* -------------------------------------------------------------------------- */
/*  Rankings                                                                   */
/* -------------------------------------------------------------------------- */

/** Someone liked a ranking: tell its owner. Call after the like was newly added. */
export function notifyRankingLike(actorId: string, rankingId: string): Promise<number> {
    return safely('ranking like', async () => {
        const [ranking] = await db
            .select({ userId: rankings.userId, title: rankings.title })
            .from(rankings)
            .where(eq(rankings.id, rankingId))
            .limit(1)
        if (!ranking || ranking.userId === actorId) return 0

        const name = await actorDisplayName(actorId)
        const made = await deliver(
            ranking.userId,
            actorId,
            `like:ranking:${rankingId}:${actorId}`,
            {
                type: 'ranking_like',
                title: ranking.title,
                message: `${name} liked your ranking`,
                actionUrl: `/rankings/${rankingId}`,
                rankingId,
                rankingTitle: ranking.title,
                likerNames: [name],
                actorName: name,
            }
        )
        return made ? 1 : 0
    })
}

/**
 * Someone commented on a ranking, or replied to a comment: tell the author of
 * the comment being answered, and the ranking's owner. Call after the comment
 * was stored.
 */
export function notifyRankingComment(
    actorId: string,
    comment: { id: string; rankingId: string; parentCommentId?: string | null; text: string }
): Promise<number> {
    return safely('ranking comment', async () => {
        const [ranking] = await db
            .select({ userId: rankings.userId, title: rankings.title })
            .from(rankings)
            .where(eq(rankings.id, comment.rankingId))
            .limit(1)
        if (!ranking) return 0

        let parent: { userId: string; text: string } | undefined
        if (comment.parentCommentId) {
            ;[parent] = await db
                .select({ userId: rankingComments.userId, text: rankingComments.text })
                .from(rankingComments)
                .where(eq(rankingComments.id, comment.parentCommentId))
                .limit(1)
        }

        const name = await actorDisplayName(actorId)
        const text = quote(comment.text)
        const base = {
            type: 'ranking_comment' as const,
            title: ranking.title,
            actionUrl: `/rankings/${comment.rankingId}`,
            rankingId: comment.rankingId,
            rankingTitle: ranking.title,
            commenterName: name,
            actorName: name,
            commentText: text,
            commentId: comment.id,
        }

        let made = 0
        // The person being answered first, then the ranking's owner when it is someone else.
        if (parent) {
            const sent = await deliver(
                parent.userId,
                actorId,
                `comment:${comment.id}:${parent.userId}`,
                {
                    ...base,
                    message: `${name} replied to your comment: "${text}"`,
                    isReply: true,
                    parentCommentText: quote(parent.text),
                }
            )
            if (sent) made++
        }
        if (!parent || ranking.userId !== parent.userId) {
            const sent = await deliver(
                ranking.userId,
                actorId,
                `comment:${comment.id}:${ranking.userId}`,
                parent
                    ? {
                          ...base,
                          message: `${name} replied to a comment on your ranking: "${text}"`,
                          isReply: true,
                          parentCommentText: quote(parent.text),
                      }
                    : { ...base, message: `${name} commented on your ranking: "${text}"` }
            )
            if (sent) made++
        }
        return made
    })
}

/* -------------------------------------------------------------------------- */
/*  Forum                                                                      */
/* -------------------------------------------------------------------------- */

const threadUrl = (threadId: string) => `/community/thread/${threadId}`

/**
 * Someone replied in a thread: tell the author of the reply being answered,
 * and the thread's owner. Call after the reply was stored.
 */
export function notifyThreadReply(
    actorId: string,
    reply: { id: string; threadId: string; parentReplyId?: string | null; content: string }
): Promise<number> {
    return safely('thread reply', async () => {
        const thread = await getThreadById(reply.threadId)
        if (!thread) return 0

        let parent: { userId: string } | null = null
        if (reply.parentReplyId) {
            const row = await getReplyById(reply.parentReplyId)
            if (row && row.threadId === thread.id) parent = row
        }

        const name = await actorDisplayName(actorId)
        const text = quote(reply.content)
        const base = {
            type: 'forum_reply' as const,
            title: thread.title,
            actionUrl: threadUrl(thread.id),
            threadId: thread.id,
            commenterName: name,
            actorName: name,
            commentText: text,
            commentId: reply.id,
        }

        let made = 0
        if (parent) {
            const sent = await deliver(
                parent.userId,
                actorId,
                `reply:${reply.id}:${parent.userId}`,
                {
                    ...base,
                    message: `${name} replied to your reply: "${text}"`,
                    isReply: true,
                }
            )
            if (sent) made++
        }
        if (!parent || thread.userId !== parent.userId) {
            const sent = await deliver(
                thread.userId,
                actorId,
                `reply:${reply.id}:${thread.userId}`,
                {
                    ...base,
                    message: `${name} replied to your thread: "${text}"`,
                }
            )
            if (sent) made++
        }
        return made
    })
}

/** Someone liked a thread: tell its owner. Call after the like was stored. */
export function notifyThreadLike(actorId: string, threadId: string): Promise<number> {
    return safely('thread like', async () => {
        const thread = await getThreadById(threadId)
        if (!thread || thread.userId === actorId) return 0

        const name = await actorDisplayName(actorId)
        const made = await deliver(thread.userId, actorId, `like:thread:${threadId}:${actorId}`, {
            type: 'forum_like',
            title: thread.title,
            message: `${name} liked your thread`,
            actionUrl: threadUrl(thread.id),
            threadId: thread.id,
            actorName: name,
        })
        return made ? 1 : 0
    })
}

/** Someone liked a reply: tell its author. Call after the like was stored. */
export function notifyReplyLike(actorId: string, replyId: string): Promise<number> {
    return safely('reply like', async () => {
        const reply = await getReplyById(replyId)
        if (!reply || reply.userId === actorId) return 0
        const thread = await getThreadById(reply.threadId)
        if (!thread) return 0

        const name = await actorDisplayName(actorId)
        const made = await deliver(reply.userId, actorId, `like:reply:${replyId}:${actorId}`, {
            type: 'forum_like',
            title: thread.title,
            message: `${name} liked your reply`,
            actionUrl: threadUrl(thread.id),
            threadId: thread.id,
            actorName: name,
        })
        return made ? 1 : 0
    })
}
