/**
 * /api/rankings
 *
 * GET  - List public rankings (no auth) or the current user's own rankings when
 *         ?scope=mine is passed.  Public listings are sorted by the `sort` query
 *         param (recent | popular | most-liked | most-viewed).
 * POST - Create a new ranking (authenticated users only).
 */

import { NextRequest, NextResponse } from 'next/server'

import { getAuthorIdentity } from '@/db/queries/profiles'

import { consumeLimits, tooManyRequests } from '@/lib/durableLimit'
import { withAuth } from '@/lib/auth-middleware'
import { currentUserId } from '@/db/queries/_helpers'
import {
    createRanking,
    getPublicRankings,
    getUserRankings,
    getUserLikedRankings,
} from '@/db/queries/rankings'
import { validateRankingFields } from '@/lib/rankingValidation'
import type { CreateRankingRequest } from '@/types/rankings'
import { clampLimit, clampOffset } from '@/lib/pagination'

/* -------------------------------------------------------------------------- */
/*  GET /api/rankings                                                          */
/* -------------------------------------------------------------------------- */

export async function GET(request: NextRequest) {
    try {
        const { searchParams } = request.nextUrl
        const scope = searchParams.get('scope') // 'mine' | null
        const sort =
            (searchParams.get('sort') as 'recent' | 'popular' | 'most-liked' | 'most-viewed') ||
            'recent'
        const limit = clampLimit(searchParams.get('limit'), 50, 100)
        const offset = clampOffset(searchParams.get('offset'))

        if (scope === 'mine') {
            // Authenticated - return the caller's own rankings
            const userId = await currentUserId()
            if (!userId) {
                return NextResponse.json(
                    { success: false, error: 'Authentication required' },
                    { status: 401 }
                )
            }
            const data = await getUserRankings(userId)
            return NextResponse.json({ success: true, data })
        }

        if (scope === 'liked') {
            // Authenticated - return rankings liked by the caller
            const userId = await currentUserId()
            if (!userId) {
                return NextResponse.json(
                    { success: false, error: 'Authentication required' },
                    { status: 401 }
                )
            }
            const result = await getUserLikedRankings(userId, limit, offset)
            return NextResponse.json({ success: true, ...result })
        }

        // Public feed - no auth required
        const result = await getPublicRankings(sort, limit, offset)
        return NextResponse.json({ success: true, ...result })
    } catch (error) {
        console.error('GET /api/rankings error:', error)
        return NextResponse.json(
            { success: false, error: 'Failed to fetch rankings' },
            { status: 500 }
        )
    }
}

/* -------------------------------------------------------------------------- */
/*  POST /api/rankings                                                         */
/* -------------------------------------------------------------------------- */

export const POST = withAuth(async (request: NextRequest, userId: string) => {
    let body: unknown
    try {
        body = await request.json()
    } catch {
        return NextResponse.json({ success: false, error: 'Invalid JSON body' }, { status: 400 })
    }

    const checked = validateRankingFields(body, 'create')
    if (!checked.ok) {
        return NextResponse.json({ success: false, error: checked.error }, { status: 400 })
    }
    const { title, description, isPublic, itemCount } = checked.value

    const limited = await consumeLimits([
        { key: `create-ranking:${userId}`, limit: 10, window: { ms: 60 * 60 * 1000 } },
    ])
    if (!limited.allowed) return tooManyRequests(limited)

    const createRequest: CreateRankingRequest = {
        title: title as string,
        description,
        isPublic: isPublic ?? true,
        itemCount: itemCount as number,
    }

    try {
        // Name and avatar come from the author's profile, never from the request.
        const author = await getAuthorIdentity(userId)
        const ranking = await createRanking(
            userId,
            author.name,
            author.username ?? undefined,
            author.avatar ?? undefined,
            createRequest
        )
        return NextResponse.json({ success: true, ranking }, { status: 201 })
    } catch (error) {
        console.error('POST /api/rankings error:', error)
        return NextResponse.json(
            { success: false, error: 'Failed to create ranking' },
            { status: 500 }
        )
    }
})
