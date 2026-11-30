import { NextRequest, NextResponse } from 'next/server'
import { childSafetyForRequest } from '@/lib/childSafetyServer'
import { filterChildSafe } from '@/utils/childSafetyFilter'
import { CHILD_SAFE_DISCOVER_PARAMS } from '@/utils/childSafetyRule'
import { apiError } from '@/utils/debugLogger'
import type { Content } from '@/typings'

const API_KEY = process.env.TMDB_API_KEY
const BASE_URL = 'https://api.themoviedb.org/3'

// Cache this route for 30 minutes
export const revalidate = 1800

export async function GET(request: NextRequest) {
    if (!API_KEY) {
        return NextResponse.json({ message: 'TMDB API key not configured' }, { status: 500 })
    }

    const searchParams = request.nextUrl.searchParams
    const mediaType = searchParams.get('media_type') || 'movie' // 'movie' or 'tv'
    const page = searchParams.get('page') || '1'
    // The server decides (lib/childSafetyServer.ts); the parameter can only add filtering.
    const childSafeMode = await childSafetyForRequest(request)

    // Genre filters
    const withGenres = searchParams.get('with_genres') // Comma-separated genre IDs

    // Advanced filters
    const voteAverageGte = searchParams.get('vote_average.gte')
    const voteAverageLte = searchParams.get('vote_average.lte')
    const primaryReleaseDateGte = searchParams.get('primary_release_date.gte')
    const primaryReleaseDateLte = searchParams.get('primary_release_date.lte')
    const firstAirDateGte = searchParams.get('first_air_date.gte')
    const firstAirDateLte = searchParams.get('first_air_date.lte')
    const voteCountGte = searchParams.get('vote_count.gte')

    try {
        // Build URL for TMDB discover API
        const discoverEndpoint = mediaType === 'tv' ? 'discover/tv' : 'discover/movie'
        const url = new URL(`${BASE_URL}/${discoverEndpoint}`)
        // TMDB API v3 requires authentication via api_key query parameter
        url.searchParams.append('api_key', API_KEY)
        url.searchParams.append('language', 'en-US')
        url.searchParams.append('page', page)
        url.searchParams.append('sort_by', 'popularity.desc')

        // Add genre filters
        if (withGenres) {
            url.searchParams.append('with_genres', withGenres)
        }

        // Add rating filters
        if (voteAverageGte) {
            url.searchParams.append('vote_average.gte', voteAverageGte)
        }
        if (voteAverageLte) {
            url.searchParams.append('vote_average.lte', voteAverageLte)
        }

        // Add date filters (different params for movies vs TV)
        if (mediaType === 'movie') {
            if (primaryReleaseDateGte) {
                url.searchParams.append('primary_release_date.gte', primaryReleaseDateGte)
            }
            if (primaryReleaseDateLte) {
                url.searchParams.append('primary_release_date.lte', primaryReleaseDateLte)
            }
        } else {
            if (firstAirDateGte) {
                url.searchParams.append('first_air_date.gte', firstAirDateGte)
            }
            if (firstAirDateLte) {
                url.searchParams.append('first_air_date.lte', firstAirDateLte)
            }
        }

        // Add vote count filter
        if (voteCountGte) {
            url.searchParams.append('vote_count.gte', voteCountGte)
        }

        // Child Safety Mode: a prefilter only; every title still passes the rule below.
        if (childSafeMode && mediaType === 'movie') {
            for (const [key, value] of Object.entries(CHILD_SAFE_DISCOVER_PARAMS)) {
                url.searchParams.set(key, value)
            }
        }

        const response = await fetch(url.toString())

        if (!response.ok) {
            throw new Error(`TMDB API error: ${response.status}`)
        }

        const data = await response.json()

        // Add media_type to each item for consistency
        let enrichedResults = data.results.map((item: Content) => ({
            ...item,
            media_type: mediaType,
        }))

        // Apply child safety filtering
        if (childSafeMode) {
            const beforeCount = enrichedResults.length

            // The shared rule (utils/childSafetyRule.ts) for every title.
            enrichedResults = await filterChildSafe(enrichedResults, API_KEY)

            const hiddenCount = beforeCount - enrichedResults.length

            return NextResponse.json(
                {
                    ...data,
                    results: enrichedResults,
                    child_safety_enabled: true,
                    hidden_count: hiddenCount,
                },
                {
                    status: 200,
                    headers: {
                        'Cache-Control': 'public, s-maxage=1800, stale-while-revalidate=3600',
                    },
                }
            )
        }

        return NextResponse.json(
            {
                ...data,
                results: enrichedResults,
            },
            {
                status: 200,
                headers: {
                    'Cache-Control': 'public, s-maxage=1800, stale-while-revalidate=3600',
                },
            }
        )
    } catch (error) {
        apiError('TMDB discover API error:', error)
        return NextResponse.json(
            { message: 'Failed to fetch content', error: (error as Error).message },
            { status: 500 }
        )
    }
}
