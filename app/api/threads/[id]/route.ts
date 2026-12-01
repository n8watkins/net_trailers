/**
 * /api/threads/[id]
 *
 * GET    - fetch a single thread (public); also increments view count
 * PATCH  - update a thread (owner or admin only)
 * DELETE - delete a thread and its replies (owner or admin only)
 */

import { NextRequest, NextResponse } from 'next/server'

import { withAuth } from '@/lib/auth-middleware'
import { currentUserId, isCurrentUserAdmin } from '@/db/queries/_helpers'
import {
    deleteThread,
    droppedImages,
    getThreadById,
    hasLikedThread,
    incrementThreadViews,
    updateThread,
} from '@/db/queries/threads'
import { consumeLimits } from '@/lib/durableLimit'
import { cleanTags } from '@/lib/forumInput'
import { deletePostImages } from '@/lib/postUploads'
import { getRequestIdentity } from '@/lib/requestIdentity'
import { ownUploads } from '@/lib/uploads'
import type { ForumCategory } from '@/types/forum'
import { FORUM_CATEGORIES } from '@/utils/forumCategories'

interface RouteContext {
    params: Promise<{ id: string }>
}

/* -------------------------------------------------------------------------- */
/*  GET /api/threads/[id]                                                      */
/* -------------------------------------------------------------------------- */

export async function GET(request: NextRequest, context: RouteContext): Promise<NextResponse> {
    const { id } = await context.params

    const thread = await getThreadById(id)
    if (!thread) {
        return NextResponse.json({ success: false, error: 'Thread not found' }, { status: 404 })
    }

    // Count a view at most once an hour per viewer (signed-in user, or guest IP).
    const { rateLimitKey } = await getRequestIdentity(request)
    const once = await consumeLimits([
        { key: `view-thread:${id}:${rateLimitKey}`, limit: 1, window: { ms: 60 * 60 * 1000 } },
    ]).catch(() => null)
    if (once?.allowed) {
        // Best-effort: a failed view count must not fail the request
        await incrementThreadViews(id).catch(() => undefined)
    }

    // Annotate like-status for the authenticated viewer
    const viewerId = await currentUserId()
    const isLikedByViewer = await hasLikedThread(viewerId, id)

    return NextResponse.json({ success: true, thread: { ...thread, isLikedByViewer } })
}

/* -------------------------------------------------------------------------- */
/*  PATCH /api/threads/[id]                                                    */
/* -------------------------------------------------------------------------- */

export const PATCH = withAuth(
    async (request: NextRequest, userId: string, context?: RouteContext) => {
        const { id } = await context!.params

        let body: unknown
        try {
            body = await request.json()
        } catch {
            return NextResponse.json(
                { success: false, error: 'Invalid JSON body' },
                { status: 400 }
            )
        }

        if (!body || typeof body !== 'object') {
            return NextResponse.json(
                { success: false, error: 'Missing request body' },
                { status: 400 }
            )
        }

        const { title, content, category, tags, images } = body as Record<string, unknown>

        const isAdmin = await isCurrentUserAdmin()
        // Images must be uploads of the thread's author (an admin edits someone else's thread).
        const before = await getThreadById(id)
        const imageOwnerId = isAdmin ? (before?.userId ?? userId) : userId
        const updated = await updateThread(id, userId, isAdmin, {
            ...(typeof title === 'string' ? { title: title.trim().slice(0, 200) } : {}),
            ...(typeof content === 'string' ? { content: content.trim().slice(0, 5000) } : {}),
            ...(typeof category === 'string' && FORUM_CATEGORIES.some((c) => c.id === category)
                ? { category: category as ForumCategory }
                : {}),
            ...(Array.isArray(tags) ? { tags: cleanTags(tags) } : {}),
            ...(Array.isArray(images) ? { images: ownUploads(images, imageOwnerId) } : {}),
        })

        if (!updated) {
            return NextResponse.json(
                { success: false, error: 'Thread not found or permission denied' },
                { status: 404 }
            )
        }

        // An edit that drops an image deletes its file (unless another post still shows it).
        if (before && Array.isArray(images)) {
            await deletePostImages(
                droppedImages(before.userId, before.images, updated.images ?? [])
            )
        }

        return NextResponse.json({ success: true, thread: updated })
    }
)

/* -------------------------------------------------------------------------- */
/*  DELETE /api/threads/[id]                                                   */
/* -------------------------------------------------------------------------- */

export const DELETE = withAuth(
    async (_request: NextRequest, userId: string, context?: RouteContext) => {
        const { id } = await context!.params

        const isAdmin = await isCurrentUserAdmin()
        const deleted = await deleteThread(id, userId, isAdmin)

        if (!deleted) {
            return NextResponse.json(
                { success: false, error: 'Thread not found or permission denied' },
                { status: 404 }
            )
        }

        await deletePostImages(deleted.images)

        return NextResponse.json({ success: true })
    }
)
