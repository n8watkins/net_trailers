import { NextRequest, NextResponse } from 'next/server'
import { isNumericId } from '@/lib/numericId'
import { apiError } from '../../../../../utils/debugLogger'
import { childSafetyForRequest } from '@/lib/childSafetyServer'
import { filterWhenChildSafe } from '@/utils/childSafetyFilter'

const API_KEY = process.env.TMDB_API_KEY
const BASE_URL = 'https://api.themoviedb.org/3'

// Cache this route for 6 hours (person credits don't change often)
export const revalidate = 21600

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    if (!API_KEY) {
        return NextResponse.json({ message: 'TMDB API key not configured' }, { status: 500 })
    }

    const { id: personId } = await params

    if (!personId) {
        return NextResponse.json({ message: 'Person ID is required' }, { status: 400 })
    }
    if (!isNumericId(personId)) {
        return NextResponse.json({ message: 'Person ID must be numeric' }, { status: 400 })
    }

    try {
        // The server decides (lib/childSafetyServer.ts); the parameter can only add filtering.
        const childSafetyMode = await childSafetyForRequest(request)

        // Fetch combined credits (movies + TV shows) for this person
        const url = `${BASE_URL}/person/${personId}/combined_credits?api_key=${API_KEY}&language=en-US`

        // TMDB data changes slowly: keep it in the data cache (R2 on the Worker) for an hour
        const response = await fetch(url, { next: { revalidate: 3600 } })

        if (!response.ok) {
            throw new Error(`TMDB API error: ${response.status}`)
        }

        const data = await response.json()

        // Build a map of unique credits, merging cast and crew data for duplicates
        // This preserves both character (acting) and ALL jobs (crew) info when someone has multiple roles
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const creditsMap = new Map<string, any>()

        // Process cast first - these have character info
        for (const item of data.cast || []) {
            const key = `${item.id}-${item.media_type}`
            creditsMap.set(key, {
                ...item,
                is_cast: true,
                jobs: [], // Initialize empty jobs array for crew roles
            })
        }

        // Process crew - merge with existing cast entries if present, accumulating ALL jobs
        for (const item of data.crew || []) {
            const key = `${item.id}-${item.media_type}`
            const existing = creditsMap.get(key)

            if (existing) {
                // Merge crew data into existing entry, ACCUMULATING all jobs
                const existingJobs = existing.jobs || []
                creditsMap.set(key, {
                    ...existing,
                    // Keep the first job/department for backward compatibility
                    job: existing.job || item.job,
                    department: existing.department || item.department,
                    // Store ALL jobs in an array for filtering
                    jobs: [...existingJobs, { job: item.job, department: item.department }],
                    is_crew: true,
                })
            } else {
                // New entry from crew only
                creditsMap.set(key, {
                    ...item,
                    is_cast: false,
                    is_crew: true,
                    jobs: [{ job: item.job, department: item.department }],
                })
            }
        }

        const uniqueCredits = Array.from(creditsMap.values())

        // Filter out very obscure content (likely unimportant appearances)
        let filteredCredits = uniqueCredits.filter((item) => {
            const voteCount = item.vote_count || 0
            // Keep if it has at least 10 votes, or if it's very recent (within 1 year)
            if (voteCount >= 10) return true

            const releaseDate =
                item.media_type === 'movie'
                    ? item.release_date || '1900-01-01'
                    : item.first_air_date || '1900-01-01'
            const yearsSinceRelease =
                (Date.now() - new Date(releaseDate).getTime()) / (365 * 24 * 60 * 60 * 1000)
            return yearsSinceRelease < 1 // Keep recent content even if low votes
        })

        // Child Safety Mode: the shared rule, after the cut above so fewer
        // titles need their rating looked up. Before, only the adult flag was
        // checked, and the raw cast and crew lists below went out unfiltered.
        filteredCredits = await filterWhenChildSafe(childSafetyMode, filteredCredits, API_KEY)
        const allowedKeys = new Set(filteredCredits.map((item) => `${item.id}-${item.media_type}`))
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const allowed = (list: any[] | undefined) =>
            childSafetyMode
                ? (list || []).filter((item) => allowedKeys.has(`${item.id}-${item.media_type}`))
                : list || []

        // Calculate priority scores for intelligent sorting
        const creditsWithScores = filteredCredits.map((item) => {
            let score = 0

            // 1. Cast vs Crew (huge difference)
            if (item.is_cast) {
                score += 1000
            } else {
                score += 100
            }

            // 2. Media Type Priority (Movies > TV Series > Talk Shows/Reality)
            if (item.media_type === 'movie') {
                score += 500 // Movies are typically more notable
            } else if (item.media_type === 'tv') {
                // Check for talk shows, news, reality TV (low-priority genres)
                const genres = item.genre_ids || []
                const isTalkShow = genres.includes(10767) // Talk
                const isNews = genres.includes(10763) // News
                const isReality = genres.includes(10764) // Reality

                if (isTalkShow || isNews || isReality) {
                    score -= 800 // Heavy penalty for talk shows/news/reality
                } else {
                    score += 200 // Regular TV series
                }

                // Episode count matters for TV (main cast vs guest appearances)
                const episodeCount = item.episode_count || 0
                if (episodeCount > 20) {
                    score += 150 // Main cast member
                } else if (episodeCount > 5) {
                    score += 50 // Recurring role
                } else if (episodeCount === 1) {
                    score -= 50 // Single episode appearance (likely guest spot)
                }
            }

            // 3. Quality Indicators
            const voteAverage = item.vote_average || 0
            const voteCount = item.vote_count || 0

            // Vote average bonus (max +100 for 10/10 rating)
            score += voteAverage * 10

            // Vote count bonus (logarithmic scale - popular content scores higher)
            if (voteCount > 0) {
                score += Math.log10(voteCount) * 20
            }

            // 4. Popularity (smaller weight than before)
            const popularity = item.popularity || 0
            score += Math.min(popularity * 2, 100) // Cap at 100

            // 5. Recency bonus (favor recent work, but not too heavily)
            const releaseDate =
                item.media_type === 'movie'
                    ? item.release_date || '1900-01-01'
                    : item.first_air_date || '1900-01-01'
            const yearsSinceRelease =
                (Date.now() - new Date(releaseDate).getTime()) / (365 * 24 * 60 * 60 * 1000)

            if (yearsSinceRelease < 2) {
                score += 50 // Recent (within 2 years)
            } else if (yearsSinceRelease < 5) {
                score += 25 // Recent-ish (within 5 years)
            }

            return { ...item, priority_score: score }
        })

        // Sort by priority score (highest first)
        creditsWithScores.sort((a, b) => {
            return b.priority_score - a.priority_score
        })

        return NextResponse.json(
            {
                id: Number(personId),
                cast: allowed(data.cast),
                crew: allowed(data.crew),
                combined: creditsWithScores,
                total_results: creditsWithScores.length,
            },
            {
                status: 200,
                headers: {
                    'Cache-Control': 'public, s-maxage=21600, stale-while-revalidate=86400',
                },
            }
        )
    } catch (error) {
        apiError('TMDB API error:', error)
        return NextResponse.json({ message: 'Failed to fetch person credits' }, { status: 500 })
    }
}
