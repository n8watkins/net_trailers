/**
 * GET /api/shares/[shareId]
 *
 * Public read of shared collection data. Validates isActive + expiry
 * server-side. Does NOT increment view count (use POST for that).
 *
 * POST /api/shares/[shareId]
 *
 * Track a view for a shared collection. CSRF-protected by proxy.ts (only
 * POST from the same origin is allowed). Separated from GET to prevent
 * view inflation via img tags, prefetch, etc.
 *
 * DELETE /api/shares/[shareId]
 *
 * Permanently delete a share link. Requires Auth.js session; only the
 * owner may delete.
 */

import { NextRequest, NextResponse } from 'next/server'

import { withAuth } from '@/lib/auth-middleware'
import { childSafetyForRequest } from '@/lib/childSafetyServer'
import { consumeLimits } from '@/lib/durableLimit'
import { getRequestIdentity } from '@/lib/requestIdentity'
import {
    deleteShare,
    getShareById,
    getSharedCollectionData,
    incrementViewCount,
    ShareRequestError,
} from '@/db/queries/shares'
import { isValidShareId } from '@/types/sharing'
import { filterWhenChildSafe } from '@/utils/childSafetyFilter'
import { apiError } from '@/utils/debugLogger'

interface RouteContext {
    params: Promise<{ shareId: string }>
}

/** The answer for a link that is malformed, missing, switched off or expired. */
function notFound() {
    return NextResponse.json(
        { success: false, error: 'Share link not found, expired, or inactive' },
        { status: 404, headers: { 'Cache-Control': 'private, no-store' } }
    )
}

/**
 * GET: Read-only fetch of shared collection data.
 * No auth required. View count is NOT incremented here.
 *
 * The titles are the snapshot's, card fields only, at most
 * SHARE_CONSTRAINTS.MAX_SHARED_TITLES. Child Safety Mode applies to them as on
 * every content route: the server decides from the visitor's account or guest
 * cookie (lib/childSafetyServer.ts), and `?childSafetyMode=true` only adds it.
 */
export async function GET(request: NextRequest, { params }: RouteContext) {
    try {
        const { shareId } = await params

        if (!isValidShareId(shareId)) return notFound()

        const data = await getSharedCollectionData(shareId)
        if (!data) return notFound()

        const childSafe = await childSafetyForRequest(request)
        const titles = await filterWhenChildSafe(
            childSafe,
            data.titles,
            process.env.TMDB_API_KEY ?? ''
        )

        return NextResponse.json(
            { success: true, data: { ...data, titles } },
            // The answer depends on who asks (Child Safety Mode): never shared by a cache.
            { headers: { 'Cache-Control': 'private, no-store' } }
        )
    } catch (error) {
        apiError('Error fetching shared collection:', error)

        return NextResponse.json(
            { success: false, error: 'Failed to load shared collection' },
            { status: 500 }
        )
    }
}

/**
 * POST: Track a view (CSRF-protected by proxy.ts).
 * No auth required. Only increments if the share is still valid.
 */
export async function POST(request: NextRequest, { params }: RouteContext) {
    try {
        const { shareId } = await params

        // Verify the share is still valid before incrementing.
        if (!(await getShareById(shareId)).valid) return notFound()

        // Counted at most once an hour per viewer (signed-in user, or guest IP).
        const { rateLimitKey } = await getRequestIdentity(request)
        const once = await consumeLimits([
            {
                key: `view-share:${shareId}:${rateLimitKey}`,
                limit: 1,
                window: { ms: 60 * 60 * 1000 },
            },
        ])
        if (!once.allowed)
            return NextResponse.json({ success: true, message: 'View already tracked' })

        await incrementViewCount(shareId)

        return NextResponse.json({ success: true, message: 'View tracked' })
    } catch (error) {
        apiError('Error tracking share view:', error)

        return NextResponse.json({ success: false, error: 'Failed to track view' }, { status: 500 })
    }
}

/**
 * DELETE: Remove share permanently. Auth required; ownership enforced in
 * the query layer (deleteShare throws if userId doesn't match).
 */
async function handleDeleteShare(
    _request: NextRequest,
    userId: string,
    context?: RouteContext
): Promise<NextResponse> {
    try {
        if (!context) {
            return NextResponse.json(
                { success: false, error: 'Invalid request context' },
                { status: 400 }
            )
        }

        const { shareId } = await context.params

        await deleteShare(shareId, userId)

        return NextResponse.json({ success: true, message: 'Share link deleted successfully' })
    } catch (error) {
        if (error instanceof ShareRequestError) {
            return NextResponse.json(
                { success: false, error: error.message },
                { status: error.status }
            )
        }
        apiError('Error deleting share:', error)
        return NextResponse.json(
            { success: false, error: 'Failed to delete share link' },
            { status: 500 }
        )
    }
}

export const DELETE = withAuth(handleDeleteShare)
