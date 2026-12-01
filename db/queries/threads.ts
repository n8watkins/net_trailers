/**
 * Drizzle query layer for forum threads & replies (server-only).
 *
 * Mirrors the Firestore behaviour that was previously in stores/forumStore.ts:
 *  - Thread CRUD with list/sort variations
 *  - Reply CRUD with replyCount / lastReply maintenance on the parent thread
 *  - Thread likes and reply likes (idempotent upsert / delete)
 *  - View counter increment
 *
 * Ownership is enforced here: the caller passes the userId that came from the
 * Auth.js session (via currentUserId()), never a client-supplied value.
 */

import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm'

import { db } from '@/db'
import { closeReportsOnDeletedContent } from '@/db/queries/reportClosing'
import { threadLikes, threadReplies, threads, replyLikes } from '@/db/schema'
import { ownedUploadKey } from '@/lib/uploads'
import type { ForumCategory, ForumSortBy } from '@/types/forum'

/** An image URL stored on a post, with the id of the post's author (who owns the file). */
export interface PostImage {
    userId: string
    url: string
}

/** What a delete removed: the images the deleted posts carried. */
export interface DeletedPost {
    images: PostImage[]
    /** Pending reports that were closed because the content is gone. */
    closedReportIds: string[]
}

const imagesOf = (userId: string, images: string[] | null): PostImage[] =>
    (images ?? []).map((url) => ({ userId, url }))

/**
 * The upload keys among `images` that no remaining thread or reply of the same
 * author still shows (the same file can be attached twice). A key is derived
 * with the post author's id, so only that author's own uploads can come back;
 * anything else is dropped. Call it after the database delete or edit.
 */
export async function unreferencedUploadKeys(images: PostImage[]): Promise<string[]> {
    const seen = new Set<string>()
    const result: string[] = []
    for (const { userId, url } of images) {
        const key = ownedUploadKey(url, userId)
        if (!key || seen.has(`${userId}\n${key}`)) continue
        seen.add(`${userId}\n${key}`)
        const [t] = await db
            .select({ id: threads.id })
            .from(threads)
            .where(and(eq(threads.userId, userId), sql`instr(${threads.images}, ${key}) > 0`))
            .limit(1)
        if (t) continue
        const [r] = await db
            .select({ id: threadReplies.id })
            .from(threadReplies)
            .where(
                and(
                    eq(threadReplies.userId, userId),
                    sql`instr(${threadReplies.images}, ${key}) > 0`
                )
            )
            .limit(1)
        if (!r) result.push(key)
    }
    return result
}

/** Images in `before` that `after` no longer lists (by upload key), all owned by `userId`. */
export function droppedImages(
    userId: string,
    before: string[] | null,
    after: string[]
): PostImage[] {
    const kept = new Set(after.map((url) => ownedUploadKey(url, userId)))
    return imagesOf(userId, before).filter(({ url }) => !kept.has(ownedUploadKey(url, userId)))
}

/* -------------------------------------------------------------------------- */
/*  Shape helpers                                                               */
/* -------------------------------------------------------------------------- */

/**
 * Plain-object representation of a thread row returned by this module.
 * Timestamps are epoch-millisecond numbers (not the old Firestore Timestamps).
 */
export interface ThreadRow {
    id: string
    title: string
    content: string
    category: string
    userId: string
    userName: string | null
    userAvatar: string | null
    createdAt: number
    updatedAt: number
    isPinned: boolean
    isLocked: boolean
    views: number
    replyCount: number
    lastReplyAt: number | null
    lastReplyBy: { userId: string; userName: string } | null
    tags: string[] | null
    likes: number
    images: string[] | null
}

export interface ThreadReplyRow {
    id: string
    threadId: string
    userId: string
    userName: string | null
    userAvatar: string | null
    content: string
    createdAt: number
    updatedAt: number | null
    isEdited: boolean
    likes: number
    parentReplyId: string | null
    mentions: string[] | null
    images: string[] | null
}

/* -------------------------------------------------------------------------- */
/*  Thread: list                                                                */
/* -------------------------------------------------------------------------- */

export interface ListThreadsOptions {
    category?: ForumCategory
    sortBy?: ForumSortBy
    limit?: number
    offset?: number
}

/**
 * List threads with optional category filter and sort order.
 * The caller is responsible for pagination (offset/limit).
 */
export async function listThreads(opts: ListThreadsOptions = {}): Promise<ThreadRow[]> {
    const { category, sortBy = 'recent', limit = 20, offset = 0 } = opts

    // Build ORDER BY clause from sortBy
    const orderExpr = (() => {
        switch (sortBy) {
            case 'popular':
                return desc(threads.views)
            case 'most-replied':
                return desc(threads.replyCount)
            // 'recent' | 'trending' both fall back to newest first
            default:
                return desc(threads.createdAt)
        }
    })()

    const rows = await db
        .select()
        .from(threads)
        .where(category ? eq(threads.category, category) : undefined)
        .orderBy(orderExpr)
        .limit(limit)
        .offset(offset)

    return rows.map(mapThreadRow)
}

/* -------------------------------------------------------------------------- */
/*  Thread: get single                                                          */
/* -------------------------------------------------------------------------- */

export async function getThreadById(id: string): Promise<ThreadRow | null> {
    const rows = await db.select().from(threads).where(eq(threads.id, id)).limit(1)
    return rows.length > 0 ? mapThreadRow(rows[0]) : null
}

/* -------------------------------------------------------------------------- */
/*  Thread: increment view count                                                */
/* -------------------------------------------------------------------------- */

export async function incrementThreadViews(id: string): Promise<void> {
    await db
        .update(threads)
        .set({ views: sql`${threads.views} + 1` })
        .where(eq(threads.id, id))
}

/* -------------------------------------------------------------------------- */
/*  Thread: get threads by userId (for public profile pages)                   */
/* -------------------------------------------------------------------------- */

export async function listThreadsByUser(userId: string, limit = 25): Promise<ThreadRow[]> {
    const rows = await db
        .select()
        .from(threads)
        .where(eq(threads.userId, userId))
        .orderBy(desc(threads.createdAt))
        .limit(limit)

    return rows.map(mapThreadRow)
}

/* -------------------------------------------------------------------------- */
/*  Thread: create                                                              */
/* -------------------------------------------------------------------------- */

export interface CreateThreadInput {
    title: string
    content: string
    category: ForumCategory
    userId: string
    userName: string | null
    userAvatar: string | null
    tags?: string[]
    images?: string[]
}

export async function createThread(input: CreateThreadInput): Promise<ThreadRow> {
    const ts = Date.now()
    const rows = await db
        .insert(threads)
        .values({
            title: input.title,
            content: input.content,
            category: input.category,
            userId: input.userId,
            userName: input.userName,
            userAvatar: input.userAvatar,
            tags: input.tags ?? [],
            images: input.images ?? [],
            createdAt: ts,
            updatedAt: ts,
            isPinned: false,
            isLocked: false,
            views: 0,
            replyCount: 0,
            likes: 0,
        })
        .returning()

    return mapThreadRow(rows[0])
}

/* -------------------------------------------------------------------------- */
/*  Thread: update (owner-only)                                                 */
/* -------------------------------------------------------------------------- */

export interface UpdateThreadInput {
    title?: string
    content?: string
    category?: ForumCategory
    tags?: string[]
    images?: string[]
}

/**
 * Update a thread. Returns null if the thread is not found or the requestor
 * does not own it (and is not an admin).
 */
export async function updateThread(
    id: string,
    requestorId: string,
    isAdmin: boolean,
    input: UpdateThreadInput
): Promise<ThreadRow | null> {
    const existing = await getThreadById(id)
    if (!existing) return null
    if (existing.userId !== requestorId && !isAdmin) return null

    const ts = Date.now()
    const rows = await db
        .update(threads)
        .set({
            ...(input.title !== undefined ? { title: input.title } : {}),
            ...(input.content !== undefined ? { content: input.content } : {}),
            ...(input.category !== undefined ? { category: input.category } : {}),
            ...(input.tags !== undefined ? { tags: input.tags } : {}),
            ...(input.images !== undefined ? { images: input.images } : {}),
            updatedAt: ts,
        })
        .where(eq(threads.id, id))
        .returning()

    return rows.length > 0 ? mapThreadRow(rows[0]) : null
}

/* -------------------------------------------------------------------------- */
/*  Thread: delete (owner or admin)                                             */
/* -------------------------------------------------------------------------- */

/**
 * Delete a thread and ALL its replies (cascades in the query layer since
 * SQLite FK cascade is enabled for the replies table via schema).
 *
 * Returns null if thread not found or caller lacks permission, otherwise the
 * images of the thread and its replies, so the caller can delete the files
 * (`deletePostImages` in lib/postUploads.ts).
 */
export async function deleteThread(
    id: string,
    requestorId: string,
    isAdmin: boolean
): Promise<DeletedPost | null> {
    const existing = await getThreadById(id)
    if (!existing) return null
    if (existing.userId !== requestorId && !isAdmin) return null
    const images = imagesOf(existing.userId, existing.images)

    // Delete associated replies, likes, reply-likes in the query layer so
    // the ON DELETE CASCADE on FK constraints cleans them up automatically.
    // Drizzle / SQLite's FK cascade should handle threadReplies -> replyLikes
    // and threads -> threadLikes, but we delete explicitly for clarity and
    // because the test database may have FK pragma off.
    // An admin deleting someone else's thread is the reviewer of its open reports.
    const reviewer = isAdmin && existing.userId !== requestorId ? requestorId : null
    let closedReportIds: string[] = []
    await db.transaction(async (tx) => {
        // 1. Collect reply ids so we can remove their reply_likes
        const replyRows = await tx
            .select({
                id: threadReplies.id,
                userId: threadReplies.userId,
                images: threadReplies.images,
            })
            .from(threadReplies)
            .where(eq(threadReplies.threadId, id))

        for (const r of replyRows) images.push(...imagesOf(r.userId, r.images))

        if (replyRows.length > 0) {
            for (const r of replyRows) {
                await tx.delete(replyLikes).where(eq(replyLikes.replyId, r.id))
            }
        }

        // 2. Delete replies
        await tx.delete(threadReplies).where(eq(threadReplies.threadId, id))

        // 3. Delete thread likes
        await tx.delete(threadLikes).where(eq(threadLikes.threadId, id))

        // 4. Delete the thread itself
        await tx.delete(threads).where(eq(threads.id, id))

        // 5. Close the open reports on the thread and its replies: the content is gone
        closedReportIds = await closeReportsOnDeletedContent(
            tx,
            [
                ['thread', [id]],
                ['reply', replyRows.map((r) => r.id)],
            ],
            reviewer
        )
    })

    return { images, closedReportIds }
}

/* -------------------------------------------------------------------------- */
/*  Thread likes                                                                */
/* -------------------------------------------------------------------------- */

export async function likeThread(userId: string, threadId: string): Promise<void> {
    await db.transaction(async (tx) => {
        // Insert only if the (threadId, userId) like doesn't already exist - the
        // unique index makes this a no-op conflict on a double-like. Bump the
        // denormalised counter ONLY when a row was actually inserted, so a
        // concurrent double-POST can never inflate it past the real like count.
        const inserted = await tx
            .insert(threadLikes)
            .values({ threadId, userId, createdAt: Date.now() })
            .onConflictDoNothing()
            .returning({ id: threadLikes.id })

        if (inserted.length > 0) {
            await tx
                .update(threads)
                .set({ likes: sql`${threads.likes} + 1` })
                .where(eq(threads.id, threadId))
        }
    })
}

export async function unlikeThread(userId: string, threadId: string): Promise<void> {
    await db.transaction(async (tx) => {
        const deleted = await tx
            .delete(threadLikes)
            .where(and(eq(threadLikes.threadId, threadId), eq(threadLikes.userId, userId)))
            .returning({ id: threadLikes.id })

        // Only decrement if a row was actually removed
        if (deleted.length > 0) {
            await tx
                .update(threads)
                .set({ likes: sql`MAX(0, ${threads.likes} - 1)` })
                .where(eq(threads.id, threadId))
        }
    })
}

/**
 * Returns whether the given user has liked the thread.
 * Safe to call for unauthenticated visitors (returns false when userId is null).
 */
export async function hasLikedThread(userId: string | null, threadId: string): Promise<boolean> {
    if (!userId) return false
    const rows = await db
        .select({ id: threadLikes.id })
        .from(threadLikes)
        .where(and(eq(threadLikes.threadId, threadId), eq(threadLikes.userId, userId)))
        .limit(1)
    return rows.length > 0
}

/**
 * Returns a Set of threadIds that the user has liked (for batch like-status checks).
 */
export async function getLikedThreadIds(
    userId: string | null,
    threadIds: string[]
): Promise<Set<string>> {
    if (!userId || threadIds.length === 0) return new Set()

    // Scope the query to the requested threads (uses the leading-userId index)
    // instead of pulling the user's entire like history on every forum-feed load.
    const rows = await db
        .select({ threadId: threadLikes.threadId })
        .from(threadLikes)
        .where(and(eq(threadLikes.userId, userId), inArray(threadLikes.threadId, threadIds)))

    return new Set(rows.map((r) => r.threadId))
}

/* -------------------------------------------------------------------------- */
/*  Thread replies: list                                                        */
/* -------------------------------------------------------------------------- */

export async function listReplies(threadId: string): Promise<ThreadReplyRow[]> {
    const rows = await db
        .select()
        .from(threadReplies)
        .where(eq(threadReplies.threadId, threadId))
        .orderBy(asc(threadReplies.createdAt))

    return rows.map(mapReplyRow)
}

/* -------------------------------------------------------------------------- */
/*  Thread replies: get single                                                  */
/* -------------------------------------------------------------------------- */

export async function getReplyById(id: string): Promise<ThreadReplyRow | null> {
    const rows = await db.select().from(threadReplies).where(eq(threadReplies.id, id)).limit(1)
    return rows.length > 0 ? mapReplyRow(rows[0]) : null
}

/* -------------------------------------------------------------------------- */
/*  Thread replies: create                                                      */
/* -------------------------------------------------------------------------- */

export interface CreateReplyInput {
    threadId: string
    userId: string
    userName: string | null
    userAvatar: string | null
    content: string
    parentReplyId?: string
    images?: string[]
}

/**
 * Create a reply and atomically bump the thread's replyCount and lastReply
 * metadata. Throws if the parent thread does not exist.
 */
export async function createReply(input: CreateReplyInput): Promise<ThreadReplyRow> {
    const ts = Date.now()

    return db.transaction(async (tx) => {
        // 1. Verify thread exists
        const threadRows = await tx
            .select()
            .from(threads)
            .where(eq(threads.id, input.threadId))
            .limit(1)

        if (threadRows.length === 0) {
            throw new Error('Thread not found')
        }

        // 2. Insert the reply
        const replyRows = await tx
            .insert(threadReplies)
            .values({
                threadId: input.threadId,
                userId: input.userId,
                userName: input.userName,
                userAvatar: input.userAvatar,
                content: input.content,
                parentReplyId: input.parentReplyId ?? null,
                images: input.images ?? [],
                mentions: [],
                createdAt: ts,
                isEdited: false,
                likes: 0,
            })
            .returning()

        // 3. Bump thread replyCount and stamp lastReply metadata
        await tx
            .update(threads)
            .set({
                replyCount: sql`${threads.replyCount} + 1`,
                lastReplyAt: ts,
                lastReplyBy: { userId: input.userId, userName: input.userName ?? '' },
                updatedAt: ts,
            })
            .where(eq(threads.id, input.threadId))

        return mapReplyRow(replyRows[0])
    })
}

/* -------------------------------------------------------------------------- */
/*  Thread replies: delete (reply owner or thread owner or admin)               */
/* -------------------------------------------------------------------------- */

/**
 * Delete a reply. Permission: the reply's author, the thread's author, or an admin.
 * Also decrements the thread's replyCount.
 *
 * Returns null if the reply is not found or caller lacks permission, otherwise
 * the reply's own images (replies to it are not deleted with it).
 */
export async function deleteReply(
    replyId: string,
    requestorId: string,
    isAdmin: boolean
): Promise<DeletedPost | null> {
    const reply = await getReplyById(replyId)
    if (!reply) return null

    // Check reply ownership first
    if (reply.userId !== requestorId) {
        // Check if requestor owns the parent thread
        if (!isAdmin) {
            const thread = await getThreadById(reply.threadId)
            if (!thread || thread.userId !== requestorId) return null
        }
    }

    // An admin deleting someone else's reply is the reviewer of its open reports.
    const reviewer = isAdmin && reply.userId !== requestorId ? requestorId : null
    let closedReportIds: string[] = []
    await db.transaction(async (tx) => {
        // 1. Remove reply likes
        await tx.delete(replyLikes).where(eq(replyLikes.replyId, replyId))

        // 2. Delete the reply
        await tx.delete(threadReplies).where(eq(threadReplies.id, replyId))

        // 3. Decrement parent thread replyCount
        await tx
            .update(threads)
            .set({
                replyCount: sql`MAX(0, ${threads.replyCount} - 1)`,
                updatedAt: Date.now(),
            })
            .where(eq(threads.id, reply.threadId))

        // 4. Close the open reports on the reply: the content is gone
        closedReportIds = await closeReportsOnDeletedContent(tx, [['reply', [replyId]]], reviewer)
    })

    return { images: imagesOf(reply.userId, reply.images), closedReportIds }
}

/* -------------------------------------------------------------------------- */
/*  Reply likes                                                                 */
/* -------------------------------------------------------------------------- */

export async function likeReply(userId: string, replyId: string): Promise<void> {
    await db.transaction(async (tx) => {
        // Bump the counter only when a new like row was actually inserted (the
        // unique index turns a double-like into a no-op conflict).
        const inserted = await tx
            .insert(replyLikes)
            .values({ replyId, userId, createdAt: Date.now() })
            .onConflictDoNothing()
            .returning({ id: replyLikes.id })

        if (inserted.length > 0) {
            await tx
                .update(threadReplies)
                .set({ likes: sql`${threadReplies.likes} + 1` })
                .where(eq(threadReplies.id, replyId))
        }
    })
}

export async function unlikeReply(userId: string, replyId: string): Promise<void> {
    await db.transaction(async (tx) => {
        const deleted = await tx
            .delete(replyLikes)
            .where(and(eq(replyLikes.replyId, replyId), eq(replyLikes.userId, userId)))
            .returning({ id: replyLikes.id })

        if (deleted.length > 0) {
            await tx
                .update(threadReplies)
                .set({ likes: sql`MAX(0, ${threadReplies.likes} - 1)` })
                .where(eq(threadReplies.id, replyId))
        }
    })
}

export async function hasLikedReply(userId: string | null, replyId: string): Promise<boolean> {
    if (!userId) return false
    const rows = await db
        .select({ id: replyLikes.id })
        .from(replyLikes)
        .where(and(eq(replyLikes.replyId, replyId), eq(replyLikes.userId, userId)))
        .limit(1)
    return rows.length > 0
}

/* -------------------------------------------------------------------------- */
/*  Private mappers                                                             */
/* -------------------------------------------------------------------------- */

type ThreadDbRow = typeof threads.$inferSelect
type ReplyDbRow = typeof threadReplies.$inferSelect

function mapThreadRow(row: ThreadDbRow): ThreadRow {
    return {
        id: row.id,
        title: row.title,
        content: row.content,
        category: row.category,
        userId: row.userId,
        userName: row.userName,
        userAvatar: row.userAvatar,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
        isPinned: row.isPinned,
        isLocked: row.isLocked,
        views: row.views,
        replyCount: row.replyCount,
        lastReplyAt: row.lastReplyAt ?? null,
        // lastReplyBy is stored as JSON text; Drizzle returns it as the typed value
        lastReplyBy: (row.lastReplyBy as { userId: string; userName: string } | null) ?? null,
        tags: (row.tags as string[] | null) ?? null,
        likes: row.likes,
        images: (row.images as string[] | null) ?? null,
    }
}

function mapReplyRow(row: ReplyDbRow): ThreadReplyRow {
    return {
        id: row.id,
        threadId: row.threadId,
        userId: row.userId,
        userName: row.userName,
        userAvatar: row.userAvatar,
        content: row.content,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt ?? null,
        isEdited: row.isEdited,
        likes: row.likes,
        parentReplyId: row.parentReplyId ?? null,
        mentions: (row.mentions as string[] | null) ?? null,
        images: (row.images as string[] | null) ?? null,
    }
}
