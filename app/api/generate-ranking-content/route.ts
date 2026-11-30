import { NextRequest, NextResponse } from 'next/server'
import { withAuth } from '@/lib/auth-middleware'
import { consumeAiQuota, quotaExhaustedMessage } from '@/lib/aiQuota'
import { sanitizeInput } from '@/utils/inputSanitization'
import { apiLog, apiError, apiWarn } from '@/utils/debugLogger'
import { loadUserPreferences } from '@/db/queries/userPreferences'
import { routeGeminiRequest, extractGeminiText } from '@/lib/geminiRouter'

/** The fields of a TMDB search hit that are read when enriching a ranking */
interface TMDBSearchMatch {
    id: number
    title?: string
    name?: string
    release_date?: string
    first_air_date?: string
    poster_path?: string | null
    vote_average?: number
    overview?: string
}
import { resolveChildSafetyForUser } from '@/lib/childSafetyServer'
import { filterChildSafeBy } from '@/utils/childSafetyFilter'

/**
 * Simplified Smart Row Generator - Single API call does everything
 *
 * Flow:
 * 1. User provides query
 * 2. Gemini returns movies with TMDB IDs + row name + metadata
 * 3. Frontend displays preview immediately
 *
 * This replaces the complex multi-step flow with instant results.
 */
async function handleGenerateRow(request: NextRequest, userId: string): Promise<NextResponse> {
    try {
        const { query, excludedIds, childSafetyMode } = await request.json()

        // Validate input
        if (!query || query.trim().length < 1) {
            return NextResponse.json({ error: 'Query is required' }, { status: 400 })
        }

        // Sanitize user query (allow queries with 1+ characters for smart search)
        const queryResult = sanitizeInput(query, 1, 500)
        if (!queryResult.isValid) {
            return NextResponse.json({ error: queryResult.error }, { status: 400 })
        }
        const sanitizedQuery = queryResult.sanitized

        // Fetch user's hidden movies from Drizzle (user_preferences JSON blob)
        let hiddenMovieIds: number[] = []
        try {
            const prefs = await loadUserPreferences(userId)
            hiddenMovieIds = (prefs.hiddenMovies ?? []).map((m) => m.id)
        } catch (error) {
            apiWarn('Error fetching hidden movies:', error)
            // Continue without filtering - not critical for functionality
        }

        const apiKey = process.env.GEMINI_API_KEY
        if (!apiKey) {
            apiError('GEMINI_API_KEY not configured')
            return NextResponse.json({ error: 'AI service unavailable' }, { status: 503 })
        }

        const quota = await consumeAiQuota(`user:${userId}`)
        if (!quota.allowed) {
            return NextResponse.json(
                { error: quotaExhaustedMessage(quota), code: 'AI_QUOTA', quota },
                { status: 429 }
            )
        }

        // Build prompt for Gemini, including excluded IDs if present
        const prompt = buildGenerateRowPrompt(sanitizedQuery, excludedIds)
        apiLog('[Generate Row] Request received', {
            queryLength: sanitizedQuery.length,
            userId,
        })

        // Call Gemini API with multi-model router
        const result = await routeGeminiRequest(
            {
                contents: [{ parts: [{ text: prompt }] }],
                generationConfig: {
                    temperature: 0.4, // Balanced creativity
                    maxOutputTokens: 4000, // Increased to handle full response with row name
                },
            },
            apiKey
        )

        if (!result.success) {
            apiError('Gemini router error:', result.error)
            throw new Error(result.error || 'Gemini request failed')
        }

        const resultText = extractGeminiText(result.data)

        if (!resultText) {
            apiError('❌ Gemini response structure:', result.data)
            throw new Error('No response from Gemini')
        }

        // Parse JSON response
        const cleanedText = resultText
            .replace(/^```json\s*\n?/i, '')
            .replace(/\n?```\s*$/, '')
            .trim()

        const geminiResult = JSON.parse(cleanedText)

        // Validate and enrich with TMDB data
        const enrichedMovies = await enrichMoviesWithTMDB(
            geminiResult.movies || [],
            geminiResult.mediaType || 'movie'
        )

        // Filter out any excluded IDs and hidden movies (double-check in case Gemini ignored the instruction)
        const excludedIdsSet = new Set([...(excludedIds || []), ...hiddenMovieIds])
        const kind = geminiResult.mediaType === 'tv' ? 'tv' : 'movie'
        // Child Safety Mode (lib/childSafetyServer.ts): the account's setting decides.
        const filteredMovies = (await resolveChildSafetyForUser(userId, childSafetyMode))
            ? await filterChildSafeBy(
                  enrichedMovies.filter((m) => !excludedIdsSet.has(m.tmdbId)),
                  (m) => ({ id: m.tmdbId, media_type: kind }),
                  process.env.TMDB_API_KEY ?? ''
              )
            : enrichedMovies.filter((m) => !excludedIdsSet.has(m.tmdbId))

        const finalResult = {
            movies: filteredMovies,
            rowName: geminiResult.rowName || 'Custom Row',
            mediaType: geminiResult.mediaType || 'movie',
            genreFallback: geminiResult.genreFallback || [],
        }

        apiLog('[Generate Row] Completed', {
            movies: filteredMovies.length,
            mediaType: finalResult.mediaType,
            userId,
        })
        return NextResponse.json({
            ...finalResult,
            _meta: result.metadata, // Include router metadata
        })
    } catch (error) {
        apiError('Generate row error:', error)
        return NextResponse.json(
            { error: 'Failed to generate row', details: (error as Error).message },
            { status: 500 }
        )
    }
}

export const POST = withAuth(handleGenerateRow)

/**
 * Build Gemini prompt for movie recommendations
 */
function buildGenerateRowPrompt(query: string, excludedIds?: number[]): string {
    const excludedIdsText =
        excludedIds && excludedIds.length > 0
            ? `\n\n**IMPORTANT:** Do NOT recommend any movies/shows with these TMDB IDs (already shown): ${excludedIds.join(', ')}`
            : ''

    return `You are a movie/TV recommendation expert with deep knowledge of TMDB (The Movie Database).

User Query: "${query}"${excludedIdsText}

Generate 10-15 movie/TV recommendations that match this query. Return ONLY this JSON structure:

{
  "movies": [
    {
      "title": "Blade Runner",
      "year": 1982
    }
  ],
  "rowName": "Dystopian Futures",
  "mediaType": "movie"|"tv"|"both",
  "genreFallback": [878, 53]
}

**CRITICAL RULES:**

1. **Title and Year Only:** Provide exact movie/TV show titles and release years. We will search TMDB to find the correct IDs.

2. **Row Name:** Create a creative, catchy name (1-4 words):
   - Use internet slang, pop culture references
   - Examples: "Peak Sci-Fi", "Certified Bangers", "Chef's Kiss", "No Skips"
   - Make it surprising and delightful!

3. **Media Type:**
   - "series/show/tv" → "tv"
   - "film/movie" → "movie"
   - Mixed or unclear → "both"

4. **Genre Fallback:** Provide 1-3 TMDB genre IDs as backup:

MOVIE GENRES:
- 28: Action, 12: Adventure, 16: Animation, 35: Comedy, 80: Crime
- 99: Documentary, 18: Drama, 10751: Family, 14: Fantasy, 36: History
- 27: Horror, 10402: Music, 9648: Mystery, 10749: Romance
- 878: Science Fiction, 53: Thriller, 10752: War, 37: Western

TV GENRES:
- 10759: Action & Adventure, 16: Animation, 35: Comedy, 80: Crime
- 99: Documentary, 18: Drama, 10751: Family, 10762: Kids
- 9648: Mystery, 10765: Sci-Fi & Fantasy, 10768: War & Politics

5. **Quality:** Only recommend titles you're confident match the query. Use exact titles as they appear in TMDB.

6. **Series & Trilogies:** For actor/director queries, group related movies together (trilogies, franchises, series in chronological order).

Examples:

Query: "dark scifi thriller"
{
  "movies": [
    {"title": "Blade Runner", "year": 1982},
    {"title": "Ex Machina", "year": 2014},
    {"title": "Moon", "year": 2009},
    {"title": "Annihilation", "year": 2018}
  ],
  "rowName": "Dystopian Nightmares",
  "mediaType": "movie",
  "genreFallback": [878, 53]
}

Query: "best denzel washington movies"
{
  "movies": [
    {"title": "Training Day", "year": 2001},
    {"title": "Malcolm X", "year": 1992},
    {"title": "Glory", "year": 1989},
    {"title": "Remember the Titans", "year": 2000}
  ],
  "rowName": "THE GOAT",
  "mediaType": "movie",
  "genreFallback": [18, 80]
}

Query: "keanu reeves movies"
{
  "movies": [
    {"title": "The Matrix", "year": 1999},
    {"title": "The Matrix Reloaded", "year": 2003},
    {"title": "The Matrix Revolutions", "year": 2003},
    {"title": "The Matrix Resurrections", "year": 2021},
    {"title": "John Wick", "year": 2014},
    {"title": "John Wick: Chapter 2", "year": 2017},
    {"title": "John Wick: Chapter 3 - Parabellum", "year": 2019},
    {"title": "John Wick: Chapter 4", "year": 2023},
    {"title": "Speed", "year": 1994},
    {"title": "Point Break", "year": 1991},
    {"title": "Bill & Ted's Excellent Adventure", "year": 1989},
    {"title": "Bill & Ted's Bogus Journey", "year": 1991},
    {"title": "Constantine", "year": 2005}
  ],
  "rowName": "Keanu's Greatest Hits",
  "mediaType": "movie",
  "genreFallback": [28, 878]
}

**NOTE:** For actor/director queries, always group franchises together in chronological order (Matrix trilogy, then John Wick series, then Bill & Ted, etc.)

Return ONLY valid JSON, no additional text.`
}

/**
 * Enrich movie data with TMDB information
 * Falls back to search if tmdbId not provided
 */
async function enrichMoviesWithTMDB(
    movies: Array<{
        title: string
        year?: number
    }>,
    mediaType: string
): Promise<
    Array<{
        title: string
        year: number
        tmdbId: number
        posterPath: string | null
        rating: number
        reason: string
    }>
> {
    const API_KEY = process.env.TMDB_API_KEY
    if (!API_KEY) {
        throw new Error('TMDB API key not configured')
    }

    const enrichedMovies: Array<{
        title: string
        year: number
        tmdbId: number
        posterPath: string | null
        rating: number
        reason: string
    }> = []

    // Process movies in parallel
    const promises = movies.map(async (movie) => {
        try {
            let tmdbId: number | null = null
            let tmdbData: TMDBSearchMatch | null = null

            // Search TMDB by title + year
            // TMDB API v3 requires authentication via api_key query parameter
            const searchEndpoint =
                mediaType === 'tv'
                    ? 'https://api.themoviedb.org/3/search/tv'
                    : 'https://api.themoviedb.org/3/search/movie'

            const searchUrl = new URL(searchEndpoint)
            searchUrl.searchParams.append('api_key', API_KEY)
            searchUrl.searchParams.append('language', 'en-US')
            searchUrl.searchParams.append('query', movie.title)
            const searchResponse = await fetch(searchUrl.toString())

            if (searchResponse.ok) {
                const searchData = await searchResponse.json()
                const results = searchData.results || []

                // Find best match by year
                let bestMatch = results[0]
                if (movie.year && results.length > 1) {
                    for (const result of results) {
                        const releaseYear = parseInt(
                            (result.release_date || result.first_air_date || '').split('-')[0]
                        )
                        if (releaseYear === movie.year) {
                            bestMatch = result
                            break
                        }
                    }
                }

                if (bestMatch) {
                    tmdbData = bestMatch
                    tmdbId = bestMatch.id
                }
            }

            // Return enriched data
            if (tmdbData && tmdbId) {
                return {
                    title: tmdbData.title || tmdbData.name || movie.title,
                    year:
                        parseInt(
                            (tmdbData.release_date || tmdbData.first_air_date || '').split('-')[0]
                        ) ||
                        movie.year ||
                        0,
                    tmdbId,
                    posterPath: tmdbData.poster_path || null,
                    rating: tmdbData.vote_average || 0,
                    reason: tmdbData.overview?.substring(0, 100) || '',
                }
            }

            return null
        } catch (error) {
            apiWarn(`Failed to enrich movie "${movie.title}":`, error)
            return null
        }
    })

    const results = await Promise.all(promises)
    enrichedMovies.push(...results.filter((m): m is NonNullable<typeof m> => m !== null))

    return enrichedMovies
}
