'use client'

import { useEffect, useRef, useState, Suspense } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import Header from '../../components/layout/Header'
import SearchResults from '../../components/search/SearchResults'
import SearchFilters from '../../components/search/SearchFilters'
import SearchBar from '../../components/search/SearchBar'
import { useSearch } from '../../hooks/useSearch'
import { useAppStore } from '../../stores/appStore'
import { useToast } from '../../hooks/useToast'
import PageLoader from '../../components/common/PageLoader'

function SearchPageContent() {
    const router = useRouter()
    const searchParams = useSearchParams()
    const {
        updateQuery,
        query,
        isLoading,
        isLoadingAll,
        hasSearched,
        results,
        isTruncated,
        searchMode,
        filteredPeopleResults,
    } = useSearch()
    const [isInitialLoad, setIsInitialLoad] = useState(true)
    const urlUpdateTimeoutRef = useRef<NodeJS.Timeout | undefined>(undefined)
    const { modal } = useAppStore()
    const showModal = modal.isOpen
    const { showError } = useToast()

    // Loading animation states
    const [loadingCounter, setLoadingCounter] = useState(0)
    const [loadingMessage, setLoadingMessage] = useState('')
    const hasShownTruncationToast = useRef(false)

    // Update search query from URL parameter (only on initial load)
    useEffect(() => {
        const q = searchParams?.get('q')
        if (isInitialLoad && q && typeof q === 'string' && q !== query) {
            updateQuery(q)
            setIsInitialLoad(false)
        } else if (isInitialLoad) {
            setIsInitialLoad(false)
        }
    }, [searchParams, query, updateQuery, isInitialLoad])

    // Loading animation effect
    useEffect(() => {
        if ((isLoading || isLoadingAll) && (!hasSearched || results.length === 0)) {
            setLoadingCounter(0)
            setLoadingMessage('🔍 Searching the database...')

            // Counter animation - faster to reach 100% before loading completes
            const counterInterval = setInterval(() => {
                setLoadingCounter((prev) => {
                    if (prev >= 100) {
                        clearInterval(counterInterval)
                        return 100
                    }
                    return prev + 2 // Increment by 2 for faster animation
                })
            }, 15) // Faster interval - completes in ~750ms

            // Message rotation - independent of counter
            const messages = [
                '🔍 Searching...',
                '🎬 Finding matches...',
                '🍿 Looking for titles...',
                '🎭 Checking database...',
                '📽️ Almost there...',
                '🌟 Loading results...',
                '✨ Ready!',
            ]

            let messageIndex = 0
            const messageInterval = setInterval(() => {
                messageIndex = (messageIndex + 1) % messages.length
                setLoadingMessage(messages[messageIndex])
            }, 500) // Change message every half second

            return () => {
                clearInterval(counterInterval)
                clearInterval(messageInterval)
            }
        }
    }, [isLoading, isLoadingAll, hasSearched, results.length])

    // Update URL when query changes (debounced to prevent interference with typing)
    useEffect(() => {
        if (!isInitialLoad && query) {
            // Check if the URL would actually change
            const currentQuery = searchParams?.get('q')
            if (currentQuery === query) {
                return // Don't update if the URL query is already the same
            }

            // Clear any existing timeout
            if (urlUpdateTimeoutRef.current) {
                clearTimeout(urlUpdateTimeoutRef.current)
            }

            // Debounce URL updates to avoid interference with typing
            urlUpdateTimeoutRef.current = setTimeout(() => {
                const params = new URLSearchParams(searchParams?.toString())
                params.set('q', query)
                router.replace(`/search?${params.toString()}`, { scroll: false })
            }, 500) // Wait 500ms after user stops typing
        }

        return () => {
            if (urlUpdateTimeoutRef.current) {
                clearTimeout(urlUpdateTimeoutRef.current)
            }
        }
    }, [query, router, searchParams, isInitialLoad])

    // Show toast notification when results are truncated
    useEffect(() => {
        if (isTruncated && !hasShownTruncationToast.current) {
            hasShownTruncationToast.current = true
            showError(
                'Some results could not load',
                'Part of the search failed. Try again in a moment.'
            )
        }

        // Reset flag when query changes or isTruncated becomes false
        if (!isTruncated) {
            hasShownTruncationToast.current = false
        }
    }, [isTruncated, showError])

    // Reset truncation toast flag when query changes (new search)
    useEffect(() => {
        hasShownTruncationToast.current = false
    }, [query])

    // Show fancy loading animation on initial load or when loading with no results
    // Check appropriate results based on search mode
    const currentResults = searchMode === 'people' ? filteredPeopleResults : results
    const showFancyLoading =
        (isLoading || isLoadingAll) && (!hasSearched || currentResults.length === 0)

    // One tree for both states: the phone search box below must stay mounted (and keep
    // focus) while a search runs, so the loading view is an overlay, not a second page.
    return (
        <div
            className={`relative min-h-screen overflow-x-clip ${showModal && `overflow-y-hidden`} bg-gradient-to-b from-gray-900/10 to-[#010511]`}
        >
            <Header />

            <main className="relative px-4 pb-32 sm:px-6 md:px-8 lg:px-16">
                {/* The page's visible heading is the result count; this names the page for screen readers. */}
                <h1 className="sr-only">Search</h1>
                {showFancyLoading && (
                    <div className="fixed inset-0 flex items-center justify-center bg-black bg-opacity-50 z-50">
                        <div className="text-center max-w-md px-6">
                            <div className="flex space-x-3 justify-center mb-6">
                                <div className="w-6 h-6 bg-brand-500 rounded-full animate-bounce"></div>
                                <div
                                    className="w-6 h-6 bg-brand-500 rounded-full animate-bounce"
                                    style={{ animationDelay: '0.1s' }}
                                ></div>
                                <div
                                    className="w-6 h-6 bg-brand-500 rounded-full animate-bounce"
                                    style={{ animationDelay: '0.2s' }}
                                ></div>
                            </div>
                            <div className="text-2xl font-bold text-white mb-6 font-mono">
                                {loadingCounter}%
                            </div>
                            <p className="text-white text-xl mb-2 min-h-[3rem] flex items-center justify-center">
                                {loadingMessage}
                            </p>
                            <p className="text-gray-400 text-sm">
                                {query ? `Searching for "${query}"` : 'Searching...'}
                            </p>
                        </div>
                    </div>
                )}

                <div className="mx-auto max-w-7xl pt-20 sm:pt-24 lg:pt-32">
                    {/* Search box: phones have no search bar in the header (only an icon that
                        opens one), so the page carries its own. From lg up the header has it.
                        It sits above the loading overlay so typing is never interrupted. */}
                    <section className="relative z-[60] mb-4 lg:hidden">
                        <SearchBar
                            placeholder="Search movies and TV shows..."
                            className="w-full"
                            inputId="search-page-input"
                            alwaysExpanded
                            voiceSourceId="search-page"
                        />
                    </section>

                    {/* Search Filters and Results (hidden, not unmounted, while the overlay shows) */}
                    <div className={showFancyLoading ? 'hidden' : undefined}>
                        <section className="mb-6">
                            <SearchFilters />
                        </section>

                        <section>
                            <SearchResults />
                        </section>
                    </div>
                </div>
            </main>
        </div>
    )
}

export default function SearchPage() {
    return (
        <Suspense fallback={<PageLoader message="Loading search..." />}>
            <SearchPageContent />
        </Suspense>
    )
}
