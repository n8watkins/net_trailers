/**
 * POST /api/shares/[shareId]/refresh
 *
 * Update a link to the collection's saved titles and name as they are now, so
 * the same address shows the owner's later changes. Auth.js session required;
 * only the owner may refresh, from the collection in their own stored data.
 *
 * Response: { success: true, share: ShareableLink } or { success: false, error }
 * with 400 (the collection has no saved titles now), 403, 404 or 429.
 */

import { NextRequest, NextResponse } from 'next/server'

import { withAuth } from '@/lib/auth-middleware'
import { consumeLimits, tooManyRequests } from '@/lib/durableLimit'
import { refreshShareSnapshot, ShareRequestError } from '@/db/queries/shares'
import { loadUserPreferences } from '@/db/queries/userPreferences'
import { apiError } from '@/utils/debugLogger'

interface RouteContext {
    params: Promise<{ shareId: string }>
}

async function handleRefreshShare(
    _request: NextRequest,
    userId: string,
    context?: RouteContext
): Promise<NextResponse> {
    const limited = await consumeLimits([
        { key: `share-refresh:user:${userId}`, limit: 20, window: { ms: 60_000 } },
    ])
    if (!limited.allowed) return tooManyRequests(limited)

    try {
        if (!context) {
            return NextResponse.json(
                { success: false, error: 'Invalid request context' },
                { status: 400 }
            )
        }
        const { shareId } = await context.params

        const share = await refreshShareSnapshot(shareId, userId, async (collectionId) => {
            const preferences = await loadUserPreferences(userId)
            return (preferences.userCreatedWatchlists ?? []).find((c) => c.id === collectionId)
        })

        return NextResponse.json({ success: true, share })
    } catch (error) {
        if (error instanceof ShareRequestError) {
            return NextResponse.json(
                { success: false, error: error.message },
                { status: error.status }
            )
        }
        apiError('Error refreshing share link:', error)
        return NextResponse.json(
            { success: false, error: 'Failed to update the share link' },
            { status: 500 }
        )
    }
}

export const POST = withAuth(handleRefreshShare)
