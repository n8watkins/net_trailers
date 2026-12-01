/**
 * /api/polls/user/[userId]
 *
 * GET - Fetch all polls created by a specific user (public profile pages).
 *       Visitors need the user's public profile and "polls created" switched on (404
 *       otherwise). Hidden polls are returned only to their owner and to admins.
 *
 * Query params:
 *   voted=true   - Instead of created polls, return polls the user has VOTED on.
 *                  This path requires the requester to be the same user (auth).
 */

import { NextRequest, NextResponse } from 'next/server'

import { currentUserId, isCurrentUserAdmin } from '@/db/queries/_helpers'
import { listPollsByUser, listPollsVotedByUser } from '@/db/queries/polls'
import { isProfileSectionPublic } from '@/db/queries/profileVisibility'

type RouteContext = { params: Promise<{ userId: string }> }

export async function GET(request: NextRequest, context: RouteContext): Promise<NextResponse> {
    const { userId: targetUserId } = await context.params

    if (!targetUserId) {
        return NextResponse.json({ success: false, error: 'Missing userId' }, { status: 400 })
    }

    const { searchParams } = new URL(request.url)
    const wantVoted = searchParams.get('voted') === 'true'

    try {
        const viewerId = await currentUserId()

        if (wantVoted) {
            // Only the user themselves may fetch their voted polls
            if (!viewerId || viewerId !== targetUserId) {
                return NextResponse.json(
                    { success: false, error: 'Authentication required to view voted polls' },
                    { status: 401 }
                )
            }
            const polls = await listPollsVotedByUser(targetUserId)
            return NextResponse.json({ success: true, polls })
        }

        // Created polls: the same decision as the profile page. Everyone but the owner
        // and admins needs the public profile on and "polls created" switched on.
        const isAdmin = viewerId ? await isCurrentUserAdmin() : false
        const isOwnerOrAdmin = viewerId === targetUserId || isAdmin
        if (!isOwnerOrAdmin && !(await isProfileSectionPublic(targetUserId, 'showPollsCreated'))) {
            return NextResponse.json({ success: false, error: 'Not found' }, { status: 404 })
        }

        const polls = await listPollsByUser(targetUserId, viewerId, isAdmin)
        return NextResponse.json({ success: true, polls })
    } catch (error) {
        console.error('[GET /api/polls/user/[userId]] error:', error)
        return NextResponse.json({ success: false, error: 'Failed to load polls' }, { status: 500 })
    }
}
