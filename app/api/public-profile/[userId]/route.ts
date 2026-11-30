import { NextRequest, NextResponse } from 'next/server'
import { apiError } from '@/utils/debugLogger'
import {
    buildPublicProfilePayload,
    getPublicProfileCacheHeaders,
    isOwnerOrAdmin,
} from '@/lib/publicProfile'

export async function GET(
    _request: NextRequest,
    { params }: { params: Promise<{ userId: string }> }
): Promise<NextResponse> {
    const { userId: rawId } = await params
    const userId = rawId?.trim()

    if (!userId) {
        return NextResponse.json(
            { error: 'Missing userId parameter' },
            { status: 400, headers: getPublicProfileCacheHeaders() }
        )
    }

    try {
        const payload = await buildPublicProfilePayload(userId, () => isOwnerOrAdmin(userId))

        if (!payload) {
            return NextResponse.json(
                { error: 'User not found' },
                { status: 404, headers: getPublicProfileCacheHeaders() }
            )
        }

        return NextResponse.json(payload, {
            status: 200,
            headers: getPublicProfileCacheHeaders(),
        })
    } catch (error) {
        const message = (error as Error).message || ''
        apiError('[PublicProfile] Failed to fetch profile:', error)
        if (message.includes('Could not load the default credentials')) {
            return NextResponse.json(
                { error: 'Admin credentials not configured' },
                { status: 503, headers: getPublicProfileCacheHeaders() }
            )
        }
        return NextResponse.json(
            {
                error: 'Failed to load profile',
                detail: process.env.NODE_ENV === 'development' ? message : undefined,
            },
            { status: 500, headers: getPublicProfileCacheHeaders() }
        )
    }
}
