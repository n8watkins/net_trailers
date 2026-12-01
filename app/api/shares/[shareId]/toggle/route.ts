/**
 * PATCH /api/shares/[shareId]/toggle
 *
 * Activate or deactivate a share link. Auth.js session required.
 * Only the owner may toggle (enforced in the query layer). Switching a link
 * back on answers 409 when the owner already has the most active links
 * allowed (SHARE_CONSTRAINTS.MAX_ACTIVE_SHARES), as making a new one does.
 *
 * Request body:
 * {
 *   isActive: boolean
 * }
 *
 * Response:
 * {
 *   success: boolean
 *   message?: string
 *   error?: string
 * }
 */

import { NextRequest, NextResponse } from 'next/server'

import { withAuth } from '@/lib/auth-middleware'
import { ShareRequestError, toggleShare } from '@/db/queries/shares'
import { apiError } from '@/utils/debugLogger'

interface RouteContext {
    params: Promise<{ shareId: string }>
}

async function handleToggleShare(
    request: NextRequest,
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

        let body: unknown
        try {
            body = await request.json()
        } catch {
            return NextResponse.json(
                { success: false, error: 'Invalid JSON body' },
                { status: 400 }
            )
        }
        const isActive = (body as { isActive?: unknown } | null)?.isActive

        if (typeof isActive !== 'boolean') {
            return NextResponse.json(
                { success: false, error: 'isActive must be a boolean' },
                { status: 400 }
            )
        }

        // Ownership and the active-link limit are enforced inside toggleShare.
        await toggleShare(shareId, userId, isActive)

        return NextResponse.json({
            success: true,
            message: `Share link ${isActive ? 'activated' : 'deactivated'} successfully`,
        })
    } catch (error) {
        if (error instanceof ShareRequestError) {
            return NextResponse.json(
                { success: false, error: error.message },
                { status: error.status }
            )
        }
        apiError('Error toggling share status:', error)
        return NextResponse.json(
            { success: false, error: 'Failed to update the share link' },
            { status: 500 }
        )
    }
}

export const PATCH = withAuth(handleToggleShare)
