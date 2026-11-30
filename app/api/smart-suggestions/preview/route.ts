import { NextRequest, NextResponse } from 'next/server'
import { isNumericId } from '@/lib/numericId'
import { TMDBApiClient } from '@/utils/tmdbApi'
import { readLimit } from '@/lib/durableLimit'
import { rateLimitRequest } from '@/lib/requestIdentity'
import { apiWarn, apiError } from '@/utils/debugLogger'
import { resolveChildSafety } from '@/lib/childSafetyServer'
import { filterWhenChildSafe } from '@/utils/childSafetyFilter'
import type { Suggestion } from '@/utils/smartRowSuggestions'
import type { Content } from '@/typings'

/** A suggestion as the client sends it back; `required` marks a person that must be present */
type PreviewSuggestion = Suggestion & { required?: boolean }
type ContentListSuggestion = Extract<PreviewSuggestion, { type: 'content_list' }>

interface DiscoverResponse {
    results?: Content[]
    total_results?: number
}

interface CreditsResponse {
    cast?: Array<{ id: number }>
    crew?: Array<{ id: number }>
}

/**
 * Preview endpoint - fetch sample content based on selected suggestions
 */
export async function POST(request: NextRequest) {
    try {
        const limited = await rateLimitRequest(
            request,
            'smart-preview',
            readLimit('SMART_PREVIEW_MAX_REQUESTS', 60),
            readLimit('SMART_PREVIEW_WINDOW_MS', 60_000)
        )
        if (limited) return limited

        const { suggestions, mediaType, childSafetyMode } = await request.json()

        if (!suggestions || !Array.isArray(suggestions) || suggestions.length === 0) {
            return NextResponse.json({ content: [] })
        }

        // Child Safety Mode (lib/childSafetyServer.ts): the server decides.
        const childSafeMode = await resolveChildSafety(childSafetyMode)
        const apiKey = process.env.TMDB_API_KEY ?? ''

        const tmdb = TMDBApiClient.getInstance()

        // Check if we have a content_list suggestion (Gemini-curated specific content)
        // For hybrid queries (e.g., "dark scifi thriller"), this takes priority in preview
        // Genres are still stored and used as fallback when row needs more content
        const contentListSuggestion = suggestions.find(
            (s: PreviewSuggestion): s is ContentListSuggestion => s.type === 'content_list'
        )
        if (contentListSuggestion) {
            // Directly fetch the specific content IDs recommended by Gemini
            // Use parallel fetching for better performance
            const tmdb = TMDBApiClient.getInstance()
            const rawIds: unknown = contentListSuggestion.value
            // Every id must be plain digits before it can reach a TMDB URL.
            if (!Array.isArray(rawIds) || !rawIds.every((id) => isNumericId(String(id)))) {
                return NextResponse.json({ error: 'Content ids must be numeric' }, { status: 400 })
            }
            const idsToFetch = (rawIds as number[]).slice(0, 20) // Limit to 20 items for preview

            const fetchPromises = idsToFetch.map(async (tmdbId: number) => {
                try {
                    const endpoint =
                        mediaType === 'tv' || mediaType === 'both'
                            ? `/tv/${tmdbId}`
                            : `/movie/${tmdbId}`

                    const item = await tmdb.fetch<Content>(endpoint, {})
                    return item
                } catch (error) {
                    apiWarn(`Failed to fetch content ${tmdbId}:`, error)
                    return null
                }
            })

            const results = await Promise.all(fetchPromises)
            const content = await filterWhenChildSafe(
                childSafeMode,
                results.filter((item) => item !== null),
                apiKey,
                { mediaType: mediaType === 'movie' ? 'movie' : 'tv' }
            )

            return NextResponse.json({
                content: content.slice(0, 10),
                totalResults: contentListSuggestion.value.length,
            })
        }

        // Build query parameters from suggestions
        const discoverParams: Record<string, string | number> = {
            sort_by: 'popularity.desc',
            'vote_count.gte': 10,
            page: 1,
        }

        // Process each suggestion type
        const requiredPeopleIds: number[] = []
        const optionalPeopleIds: number[] = []

        for (const suggestion of suggestions as PreviewSuggestion[]) {
            switch (suggestion.type) {
                case 'genre':
                    if (Array.isArray(suggestion.value)) {
                        discoverParams.with_genres = suggestion.value.join(',')
                    }
                    break

                case 'rating':
                    if (suggestion.value.min) {
                        discoverParams['vote_average.gte'] = suggestion.value.min
                    }
                    if (suggestion.value.max) {
                        discoverParams['vote_average.lte'] = suggestion.value.max
                    }
                    break

                case 'year_range':
                    if (suggestion.value.min) {
                        discoverParams['primary_release_date.gte'] = `${suggestion.value.min}-01-01`
                        discoverParams['first_air_date.gte'] = `${suggestion.value.min}-01-01`
                    }
                    if (suggestion.value.max) {
                        discoverParams['primary_release_date.lte'] = `${suggestion.value.max}-12-31`
                        discoverParams['first_air_date.lte'] = `${suggestion.value.max}-12-31`
                    }
                    break

                case 'actor':
                case 'director': {
                    const peopleArray = Array.isArray(suggestion.value)
                        ? suggestion.value
                        : [suggestion.value]

                    // Separate required (AND logic) vs optional (OR logic)
                    if (suggestion.required) {
                        requiredPeopleIds.push(...peopleArray)
                    } else {
                        optionalPeopleIds.push(...peopleArray)
                    }
                    break
                }

                case 'studio':
                    discoverParams.with_companies = suggestion.value
                    break

                case 'certification':
                    if (Array.isArray(suggestion.value)) {
                        discoverParams.certification = suggestion.value.join('|')
                        discoverParams.certification_country = 'US'
                    }
                    break
            }
        }

        // Add people IDs (TMDB uses with_people for both actors and directors)
        // For required people (AND logic), we'll need to filter results client-side
        // For optional people (OR logic), TMDB's with_people handles this natively
        const allPeopleIds = [...requiredPeopleIds, ...optionalPeopleIds]
        if (allPeopleIds.length > 0) {
            discoverParams.with_people = allPeopleIds.join(',')
        }

        // Fetch content based on media type
        let content: Content[] = []
        let totalResults = 0

        if (mediaType === 'movie' || mediaType === 'both') {
            const movieParams = { ...discoverParams }
            delete movieParams.first_air_date
            const movies = await tmdb.fetch<DiscoverResponse>('/discover/movie', movieParams)
            if (movies && Array.isArray(movies.results)) {
                content.push(...movies.results.slice(0, 10))
                totalResults += movies.total_results || 0
            }
        }

        if (mediaType === 'tv' || mediaType === 'both') {
            const tvParams = { ...discoverParams }
            delete tvParams.primary_release_date
            const shows = await tmdb.fetch<DiscoverResponse>('/discover/tv', tvParams)
            if (shows && Array.isArray(shows.results)) {
                content.push(...shows.results.slice(0, 10))
                totalResults += shows.total_results || 0
            }
        }

        // Client-side filtering for required people (AND logic)
        // TMDB's with_people uses OR logic, so we need to filter to ensure ALL required people are present
        if (requiredPeopleIds.length > 1) {
            const filteredContent = []

            for (const item of content) {
                // Fetch credits for this item to check if all required people are present
                try {
                    const creditsEndpoint =
                        item.media_type === 'movie' || mediaType === 'movie'
                            ? `/movie/${item.id}/credits`
                            : `/tv/${item.id}/credits`

                    const credits = await tmdb.fetch<CreditsResponse>(creditsEndpoint, {})

                    // Get all person IDs in this content (cast + crew)
                    const castIds = credits?.cast?.map((c) => c.id) || []
                    const crewIds = credits?.crew?.map((c) => c.id) || []
                    const allPersonIds = new Set([...castIds, ...crewIds])

                    // Check if ALL required people are present
                    const hasAllRequiredPeople = requiredPeopleIds.every((id) =>
                        allPersonIds.has(id)
                    )

                    if (hasAllRequiredPeople) {
                        filteredContent.push(item)
                    }
                } catch (error) {
                    // If credits fetch fails, skip this item
                    apiWarn(`Failed to fetch credits for ${item.id}:`, error)
                }

                // Stop if we have enough items
                if (filteredContent.length >= 10) break
            }

            content = filteredContent
        } else {
            // No filtering needed, just limit to 10 items
            content = content.slice(0, 10)
        }

        content = await filterWhenChildSafe(childSafeMode, content, apiKey)

        return NextResponse.json({ content, totalResults })
    } catch (error) {
        apiError('Preview fetch error:', error)
        return NextResponse.json({ content: [] })
    }
}
