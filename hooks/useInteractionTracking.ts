import { useCallback } from 'react'
import { usePathname } from 'next/navigation'
import { useSessionStore } from '@/stores/sessionStore'
import { useSessionData } from './useSessionData'
import { authenticatedFetch } from '@/lib/authenticatedFetch'
import type { Content } from '@/typings'
import type { InteractionType, InteractionSource } from '@/types/interactions'
import { trackingLog } from '@/utils/debugLogger'

/**
 * Helper that converts a Content object into the minimal fields the
 * POST /api/interactions endpoint expects. Mirrors the old
 * createInteractionFromContent() logic without the old Firestore dependency.
 */
function buildInteractionPayload(
    content: Content,
    interactionType: InteractionType,
    options?: {
        trailerDuration?: number
        searchQuery?: string
        collectionId?: string
        source?: InteractionSource
    }
): Record<string, unknown> {
    // Determine media type: prefer explicit media_type, fall back to structure.
    let mediaType: 'movie' | 'tv' = content.media_type as 'movie' | 'tv'
    if (!mediaType) {
        mediaType = 'title' in content && (content as { title?: string }).title ? 'movie' : 'tv'
    }

    const payload: Record<string, unknown> = {
        contentId: content.id,
        mediaType,
        interactionType,
        genreIds: content.genre_ids ?? [],
    }

    if (options?.trailerDuration !== undefined) payload.trailerDuration = options.trailerDuration
    if (options?.searchQuery) payload.searchQuery = options.searchQuery
    if (options?.collectionId) payload.collectionId = options.collectionId
    if (options?.source) payload.source = options.source

    return payload
}

/**
 * Hook for tracking user interactions
 *
 * Usage:
 * const { trackInteraction } = useInteractionTracking()
 * trackInteraction.viewModal(content)
 * trackInteraction.playTrailer(content, 45)
 */
export function useInteractionTracking() {
    const sessionType = useSessionStore((state) => state.sessionType)
    const { improveRecommendations } = useSessionData()

    /**
     * Generic track function
     */
    const track = useCallback(
        async (
            content: Content,
            interactionType: InteractionType,
            options?: {
                trailerDuration?: number
                searchQuery?: string
                collectionId?: string
                source?: InteractionSource
            }
        ): Promise<void> => {
            // Skip tracking for guest users (no server session)
            if (sessionType !== 'authenticated') {
                trackingLog('[Tracking] Skipping interaction (guest mode or no user ID)')
                return
            }

            // Skip tracking if user has disabled recommendation improvements
            if (!improveRecommendations) {
                trackingLog(
                    '[Tracking] Skipping interaction (user disabled recommendation improvements)'
                )
                return
            }

            try {
                const payload = buildInteractionPayload(content, interactionType, options)

                await authenticatedFetch('/api/interactions', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(payload),
                })

                trackingLog(`[Tracking] Logged ${interactionType} for content ${content.id}`)
            } catch (error) {
                // Fail silently - don't disrupt user experience
                console.error('[Tracking] Failed to log interaction:', error)
            }
        },
        [sessionType, improveRecommendations]
    )

    /**
     * Track modal view
     */
    const viewModal = useCallback(
        (content: Content, source?: InteractionSource) => {
            return track(content, 'view_modal', { source })
        },
        [track]
    )

    /**
     * Track adding to watchlist
     */
    const addToWatchlist = useCallback(
        (content: Content, source?: InteractionSource) => {
            return track(content, 'add_to_watchlist', { source })
        },
        [track]
    )

    /**
     * Track removing from watchlist
     */
    const removeFromWatchlist = useCallback(
        (content: Content, source?: InteractionSource) => {
            return track(content, 'remove_from_watchlist', { source })
        },
        [track]
    )

    /**
     * Track liking content
     */
    const like = useCallback(
        (content: Content, source?: InteractionSource) => {
            return track(content, 'like', { source })
        },
        [track]
    )

    /**
     * Track unliking content
     */
    const unlike = useCallback(
        (content: Content, source?: InteractionSource) => {
            return track(content, 'unlike', { source })
        },
        [track]
    )

    /**
     * Track playing trailer
     */
    const playTrailer = useCallback(
        (content: Content, duration?: number, source?: InteractionSource) => {
            return track(content, 'play_trailer', {
                trailerDuration: duration,
                source,
            })
        },
        [track]
    )

    /**
     * Track hiding content
     */
    const hideContent = useCallback(
        (content: Content, source?: InteractionSource) => {
            return track(content, 'hide_content', { source })
        },
        [track]
    )

    /**
     * Track unhiding content
     */
    const unhideContent = useCallback(
        (content: Content, source?: InteractionSource) => {
            return track(content, 'unhide_content', { source })
        },
        [track]
    )

    /**
     * Track search interaction
     */
    const search = useCallback(
        (content: Content, searchQuery: string, source?: InteractionSource) => {
            return track(content, 'search', { searchQuery, source })
        },
        [track]
    )

    /**
     * Track voice search interaction
     */
    const voiceSearch = useCallback(
        (content: Content, searchQuery: string, source?: InteractionSource) => {
            return track(content, 'voice_search', { searchQuery, source })
        },
        [track]
    )

    return {
        // Individual tracking functions
        viewModal,
        addToWatchlist,
        removeFromWatchlist,
        like,
        unlike,
        playTrailer,
        hideContent,
        unhideContent,
        search,
        voiceSearch,

        // Generic track function for custom use
        track,
    }
}

/**
 * Helper hook to determine interaction source based on current route
 *
 * Usage:
 * const source = useInteractionSource()
 * trackInteraction.viewModal(content, source)
 */
export function useInteractionSource(): InteractionSource {
    const pathname = usePathname()

    if (pathname === '/') return 'home'
    if (pathname.startsWith('/search')) return 'search'
    if (pathname.startsWith('/rows')) return 'collection'
    if (pathname.startsWith('/collections/watch-later')) return 'watchlist'
    if (pathname.startsWith('/collections')) return 'collection'
    if (pathname.startsWith('/rankings')) return 'modal'
    if (pathname.startsWith('/community')) return 'modal'

    return 'modal'
}
