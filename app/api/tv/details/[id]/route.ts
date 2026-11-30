import { NextRequest, NextResponse } from 'next/server'
import { isNumericId } from '@/lib/numericId'
import {
    TMDBApiClient,
    setCacheHeaders as _setCacheHeaders,
    handleApiError as _handleApiError,
} from '../../../../../utils/tmdbApi'
import { childSafetyForRequest } from '@/lib/childSafetyServer'
import { childSafetyBlocked, isChildSafe } from '@/utils/childSafetyFilter'
import { apiError } from '@/utils/debugLogger'
import { tmdbErrorResponse } from '@/utils/tmdbErrorResponse'

// Cache this route for 6 hours
export const revalidate = 21600

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    const { id } = await params
    // The server decides (lib/childSafetyServer.ts); the parameter can only add filtering.
    const childSafeMode = await childSafetyForRequest(request)

    if (!id) {
        return NextResponse.json({ message: 'TV show ID is required' }, { status: 400 })
    }
    if (!isNumericId(id)) {
        return NextResponse.json({ message: 'ID must be numeric' }, { status: 400 })
    }

    try {
        const tmdbClient = TMDBApiClient.getInstance()
        const data = await tmdbClient.getMovieDetails(id, 'tv')

        // Child Safety Mode: the shared rule (utils/childSafetyRule.ts), on the
        // same ratings lookup the lists use
        if (
            childSafeMode &&
            !(await isChildSafe(
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                { ...(data as any), media_type: 'tv' },
                process.env.TMDB_API_KEY ?? ''
            ))
        ) {
            return childSafetyBlocked()
        }

        // Cache for 6 hours (TV details don't change often)
        return NextResponse.json(data, {
            status: 200,
            headers: {
                'Cache-Control': 'public, s-maxage=21600, stale-while-revalidate=86400',
            },
        })
    } catch (error) {
        apiError('Failed to fetch TV show details:', error)
        return tmdbErrorResponse(error, 'Failed to fetch TV show details')
    }
}
