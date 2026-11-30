/**
 * System Recommendation Row
 *
 * A reusable component for rendering system recommendation rows (Trending, Top Rated).
 * These rows fetch from TMDB API endpoints and respect user customization settings.
 */

'use client'

import { useEffect, useState, useMemo, useCallback, useRef } from 'react'
import { Content } from '../../typings'
import Row from '../content/Row'
import { useHomeRowDedupe } from '../home/HomeRowDedupe'
import { useSessionStore } from '../../stores/sessionStore'
import { useAuthStore } from '../../stores/authStore'
import { useGuestStore } from '../../stores/guestStore'
import { SystemRecommendationId } from '../../types/recommendations'
import { Collection } from '../../types/collections'
import {
    generateSystemRecommendationName,
    getSystemRecommendationEmoji,
} from '../../utils/systemRecommendationNames'
import RowSkeleton from '../content/RowSkeleton'

interface SystemRecommendationRowProps {
    /** The type of system recommendation */
    recommendationId: SystemRecommendationId
    /** Fallback name if user hasn't customized */
    defaultName: string
    /** Movie API endpoint (e.g., '/api/movies/trending') */
    movieEndpoint: string
    /** TV API endpoint (e.g., '/api/tv/trending') */
    tvEndpoint: string
    /** Callback when loading completes (success or failure) */
    onLoadComplete?: () => void
}

export default function SystemRecommendationRow({
    recommendationId,
    defaultName,
    movieEndpoint,
    tvEndpoint,
    onLoadComplete,
}: SystemRecommendationRowProps) {
    const [content, setContent] = useState<Content[]>([])
    const [isLoading, setIsLoading] = useState(true)
    const [error, setError] = useState<string | null>(null)

    const sessionType = useSessionStore((state) => state.sessionType)

    // Get system recommendations from the appropriate store
    const authSystemRecommendations = useAuthStore((state) => state.systemRecommendations)
    const guestSystemRecommendations = useGuestStore((state) => state.systemRecommendations)
    const systemRecommendations =
        sessionType === 'authenticated' ? authSystemRecommendations : guestSystemRecommendations

    // Get child safety mode from appropriate store
    const authChildSafetyMode = useAuthStore((state) => state.childSafetyMode)
    const guestChildSafetyMode = useGuestStore((state) => state.childSafetyMode)
    const childSafetyMode =
        sessionType === 'authenticated' ? authChildSafetyMode : guestChildSafetyMode

    // Find this recommendation's settings
    const recommendation = useMemo(() => {
        return systemRecommendations.find((r) => r.id === recommendationId)
    }, [systemRecommendations, recommendationId])

    // Get settings with defaults
    const isEnabled = recommendation?.enabled ?? true
    const mediaType = recommendation?.mediaType || 'both'
    const genres = recommendation?.genres || []

    // Auto-generate display name based on mediaType and genres
    const displayName = generateSystemRecommendationName({
        recommendationId,
        mediaType,
        genres,
    })
    const emoji = getSystemRecommendationEmoji(recommendationId)

    // Convert the system recommendation to a Collection for Row's edit functionality
    const collectionForEdit = useMemo((): Collection | null => {
        if (!recommendation) return null
        return {
            id: recommendation.id,
            name: recommendation.name || defaultName,
            items: [],
            order: recommendation.order,
            displayAsRow: recommendation.enabled,
            enabled: recommendation.enabled,
            mediaType: recommendation.mediaType || 'both',
            genres: recommendation.genres || [],
            genreLogic: 'OR',
            emoji: recommendation.emoji,
            isSystemCollection: true,
            isSpecialCollection: true, // Trending/Top Rated are special (no genre filtering required)
            canEdit: true,
            canDelete: false,
            canGenerateMore: true,
            createdAt: Date.now(),
            updatedAt: Date.now(),
            collectionType: 'tmdb-genre',
        }
    }, [recommendation, defaultName])

    // Create a signature for dependencies to trigger re-fetch
    const settingsSignature = useMemo(
        () => `${mediaType}-${genres.join(',')}-${childSafetyMode}`,
        [mediaType, genres, childSafetyMode]
    )

    // Counts fetch runs, so an answer that arrives after a newer run started is ignored
    const latestFetch = useRef(0)

    // Fetch content based on settings
    const fetchContent = useCallback(async () => {
        const myRun = ++latestFetch.current
        const isStale = () => myRun !== latestFetch.current
        if (!isEnabled) {
            setContent([])
            setIsLoading(false)
            return
        }

        setIsLoading(true)
        setError(null)

        try {
            const results: Content[] = []
            const genresParam = genres.length > 0 ? `&genres=${genres.join(',')}` : ''
            const childSafeParam = childSafetyMode ? '&childSafetyMode=true' : ''

            // Fetch first 2 pages to get 40 items (20 per page) for reliable infinite scroll
            // Fetch based on media type setting
            if (mediaType === 'movie' || mediaType === 'both') {
                const [moviePage1, moviePage2] = await Promise.all([
                    fetch(`${movieEndpoint}?page=1${genresParam}${childSafeParam}`),
                    fetch(`${movieEndpoint}?page=2${genresParam}${childSafeParam}`),
                ])

                if (moviePage1.ok) {
                    const movieData = await moviePage1.json()
                    results.push(
                        ...(movieData.results || []).map((item: Content) => ({
                            ...item,
                            media_type: 'movie' as const,
                        }))
                    )
                }
                if (moviePage2.ok) {
                    const movieData = await moviePage2.json()
                    results.push(
                        ...(movieData.results || []).map((item: Content) => ({
                            ...item,
                            media_type: 'movie' as const,
                        }))
                    )
                }
            }

            if (mediaType === 'tv' || mediaType === 'both') {
                const [tvPage1, tvPage2] = await Promise.all([
                    fetch(`${tvEndpoint}?page=1${genresParam}${childSafeParam}`),
                    fetch(`${tvEndpoint}?page=2${genresParam}${childSafeParam}`),
                ])

                if (tvPage1.ok) {
                    const tvData = await tvPage1.json()
                    results.push(
                        ...(tvData.results || []).map((item: Content) => ({
                            ...item,
                            media_type: 'tv' as const,
                        }))
                    )
                }
                if (tvPage2.ok) {
                    const tvData = await tvPage2.json()
                    results.push(
                        ...(tvData.results || []).map((item: Content) => ({
                            ...item,
                            media_type: 'tv' as const,
                        }))
                    )
                }
            }

            // Deduplicate and shuffle if both types
            const seen = new Set<number>()
            const deduped = results.filter((item) => {
                if (seen.has(item.id)) return false
                seen.add(item.id)
                return true
            })

            // If fetching both, interleave results for variety
            if (mediaType === 'both' && deduped.length > 0) {
                // Sort by popularity but keep some randomness
                deduped.sort((a, b) => (b.popularity || 0) - (a.popularity || 0))
            }

            // A newer fetch has started (settings changed): drop this older answer
            if (isStale()) return

            // Limit to 40 items for initial display (increased to ensure infinite scroll triggers reliably)
            setContent(deduped.slice(0, 40))
        } catch (err) {
            if (isStale()) return
            console.error(`Error fetching ${recommendationId}:`, err)
            setError(`Failed to load ${displayName}`)
            setContent([])
        } finally {
            if (!isStale()) setIsLoading(false)
        }
    }, [
        isEnabled,
        mediaType,
        genres,
        childSafetyMode,
        movieEndpoint,
        tvEndpoint,
        recommendationId,
        displayName,
    ])

    // Fetch content when settings change
    useEffect(() => {
        fetchContent()
        return () => {
            // A newer run (or unmount) makes the answer of this one stale
            latestFetch.current += 1
        }
    }, [fetchContent, settingsSignature])

    // Notify parent when loading completes
    useEffect(() => {
        if (!isLoading && onLoadComplete) {
            onLoadComplete()
        }
    }, [isLoading, onLoadComplete])

    // Share this row's titles with the rows below it, and skip titles the rows above show
    const dedupe = useHomeRowDedupe(
        recommendationId,
        !isEnabled || error ? [] : isLoading ? undefined : content
    )

    // Links like /#trending land on this row once it has rendered (rows load after the page)
    const isVisible = isEnabled && !isLoading && dedupe.ready && !error && content.length > 0
    useEffect(() => {
        if (!isVisible || window.location.hash !== `#${recommendationId}`) return
        // Wait a beat so the router's own scroll-to-top after navigation has happened
        const timer = setTimeout(() => {
            document.getElementById(recommendationId)?.scrollIntoView({ block: 'start' })
        }, 150)
        return () => clearTimeout(timer)
    }, [isVisible, recommendationId])

    // Don't render if disabled
    if (!isEnabled) {
        return null
    }

    // While loading, or until the rows above have settled, hold the row's space
    // so the rows below it don't jump
    if (isLoading || !dedupe.ready) {
        return <RowSkeleton />
    }

    // Don't render if error or no content
    if (error || content.length === 0) {
        return null
    }

    // Build the title with emoji
    const title = emoji ? `${emoji} ${displayName}` : displayName

    // Build apiEndpoint for infinite scroll
    // For "both" media types, we'll use the movie endpoint as primary
    // Note: Infinite scroll works best with single media type, but we support both
    const baseEndpoint = mediaType === 'tv' ? tvEndpoint : movieEndpoint
    const genresParam = genres.length > 0 ? `genres=${genres.join(',')}` : ''
    const childSafeParam = childSafetyMode ? 'childSafetyMode=true' : ''
    const params = [genresParam, childSafeParam].filter(Boolean).join('&')
    const apiEndpoint = params ? `${baseEndpoint}?${params}` : baseEndpoint

    return (
        <div id={recommendationId} className="scroll-mt-28">
            <Row
                title={title}
                content={content}
                collection={collectionForEdit}
                apiEndpoint={apiEndpoint}
                excludeKeys={dedupe.exclude}
            />
        </div>
    )
}

interface WrapperRowProps {
    onLoadComplete?: () => void
}

/**
 * TrendingRow - Wrapper component for trending content
 */
export function TrendingRow({ onLoadComplete }: WrapperRowProps) {
    return (
        <SystemRecommendationRow
            recommendationId="trending"
            defaultName="Trending"
            movieEndpoint="/api/movies/trending"
            tvEndpoint="/api/tv/trending"
            onLoadComplete={onLoadComplete}
        />
    )
}

/**
 * TopRatedRow - Wrapper component for top rated content
 */
export function TopRatedRow({ onLoadComplete }: WrapperRowProps) {
    return (
        <SystemRecommendationRow
            recommendationId="top-rated"
            defaultName="Top Rated"
            movieEndpoint="/api/movies/top-rated"
            tvEndpoint="/api/tv/top-rated"
            onLoadComplete={onLoadComplete}
        />
    )
}
