/**
 * /api/rankings/[id]/comments
 *
 * GET  - List comments for a ranking (no auth; replies are embedded in the response).
 * POST - Create a new comment or reply (authenticated users only).
 */

import { NextRequest, NextResponse } from 'next/server'

import { getAuthorIdentity } from '@/db/queries/profiles'

import { withAuth } from '@/lib/auth-middleware'
import { canViewRanking } from '@/db/queries/rankings'
import { currentUserId } from '@/db/queries/_helpers'
import { consumeLimits, tooManyRequests } from '@/lib/durableLimit'
import { createComment, getRankingComments } from '@/db/queries/rankingComments'
import { notifyRankingComment } from '@/lib/socialNotifications'
import type { CreateCommentRequest } from '@/types/rankings'
import { clampLimit, clampOffset } from '@/lib/pagination'

/* -------------------------------------------------------------------------- */
/*  GET /api/rankings/[id]/comments                                            */
/* -------------------------------------------------------------------------- */

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    try {
        const { id: rankingId } = await params
        const { searchParams } = request.nextUrl
        const limit = clampLimit(searchParams.get('limit'), 50, 100)
        const offset = clampOffset(searchParams.get('offset'))

        if (!rankingId) {
            return NextResponse.json(
                { success: false, error: 'Ranking ID is required' },
                { status: 400 }
            )
        }

        if (!(await canViewRanking(rankingId, await currentUserId()))) {
            return NextResponse.json(
                { success: false, error: 'Ranking not found' },
                { status: 404 }
            )
        }

        const result = await getRankingComments(rankingId, limit, offset)
        return NextResponse.json({ success: true, ...result })
    } catch (error) {
        console.error('GET /api/rankings/[id]/comments error:', error)
        return NextResponse.json(
            { success: false, error: 'Failed to fetch comments' },
            { status: 500 }
        )
    }
}

/* -------------------------------------------------------------------------- */
/*  POST /api/rankings/[id]/comments                                           */
/* -------------------------------------------------------------------------- */

export const POST = withAuth(
    async (request: NextRequest, userId: string, context?: { params: Promise<{ id: string }> }) => {
        const { id: rankingId } = await context!.params

        if (!rankingId) {
            return NextResponse.json(
                { success: false, error: 'Ranking ID is required' },
                { status: 400 }
            )
        }

        let body: unknown
        try {
            body = await request.json()
        } catch {
            return NextResponse.json(
                { success: false, error: 'Invalid JSON body' },
                { status: 400 }
            )
        }

        const { type, positionNumber, text, parentCommentId } = body as {
            type?: 'ranking' | 'position'
            positionNumber?: number
            text?: string
            parentCommentId?: string
        }

        if (!text || typeof text !== 'string' || text.trim().length === 0) {
            return NextResponse.json(
                { success: false, error: 'Comment text is required' },
                { status: 400 }
            )
        }

        if (text.trim().length > 500) {
            return NextResponse.json(
                { success: false, error: 'Comment exceeds maximum length of 500 characters' },
                { status: 400 }
            )
        }

        const limited = await consumeLimits([
            { key: `create-comment:${userId}`, limit: 30, window: { ms: 60 * 60 * 1000 } },
        ])
        if (!limited.allowed) return tooManyRequests(limited)

        const createRequest: CreateCommentRequest = {
            rankingId,
            type: type ?? 'ranking',
            positionNumber,
            text: text.trim(),
            parentCommentId,
        }

        try {
            // Name and avatar come from the author's profile, never from the request.
            const author = await getAuthorIdentity(userId)
            const comment = await createComment(
                userId,
                author.name,
                author.avatar ?? undefined,
                createRequest
            )
            // In-app notification for the person answered and the ranking's owner;
            // never fails the comment.
            await notifyRankingComment(userId, {
                id: comment.id,
                rankingId,
                parentCommentId: createRequest.parentCommentId,
                text: createRequest.text,
            })
            return NextResponse.json({ success: true, comment }, { status: 201 })
        } catch (error) {
            const msg = error instanceof Error ? error.message : 'Failed to create comment'
            const status = msg.includes('not found') ? 404 : msg.includes('maximum') ? 422 : 500
            console.error('POST /api/rankings/[id]/comments error:', error)
            return NextResponse.json({ success: false, error: msg }, { status })
        }
    }
)
