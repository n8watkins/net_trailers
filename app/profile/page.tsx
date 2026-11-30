/**
 * Profile Page - Cinematic Edition
 *
 * Premium streaming-style user profile with:
 * - Cinematic hero header with atmospheric gradients
 * - Glassmorphic panels and cards
 * - Brand-red accent glows
 * - Soft rim lighting on avatars and images
 * - Hover animations and micro-transitions
 */

'use client'

import { useEffect, useState, useMemo } from 'react'
import Link from '@/components/common/Link'
import { EyeIcon, PencilIcon } from '@heroicons/react/24/outline'
import useAuth from '../../hooks/useAuth'
import useUserData from '../../hooks/useUserData'
import PageLoader from '../../components/common/PageLoader'
import Header from '../../components/layout/Header'
import { GuestModeNotification } from '../../components/auth/GuestModeNotification'
import { useAuthStatus } from '../../hooks/useAuthStatus'
import { useRankingStore } from '../../stores/rankingStore'
import { useForumStore } from '../../stores/forumStore'
import { useSessionStore } from '../../stores/sessionStore'
import { useProfileStore } from '../../stores/profileStore'
import { useWatchHistoryStore } from '../../stores/watchHistoryStore'
import { LikedContentSection } from '../../components/profile/LikedContentSection'
import { WatchHistorySection } from '../../components/profile/WatchHistorySection'
import { RankingsSection } from '../../components/profile/RankingsSection'
import { CollectionsSection } from '../../components/profile/CollectionsSection'
import { ForumActivitySection } from '../../components/profile/ForumActivitySection'
import type { PollSummary, ThreadSummary } from '../../types/forum'
import { authenticatedFetch } from '@/lib/authenticatedFetch'
import type { PollRowWithVote } from '@/db/queries/polls'

// Helper to coerce epoch-ms numbers (API) or old Firestore-style objects to number | null
const timestampToNumber = (ts: unknown): number | null => {
    if (!ts) return null
    if (typeof ts === 'number') return ts
    if (typeof ts === 'object' && ts !== null && 'toMillis' in ts) {
        try {
            return (ts as { toMillis: () => number }).toMillis()
        } catch {
            return null
        }
    }
    return null
}

export default function ProfilePage() {
    const { user, loading: authLoading } = useAuth()
    const userData = useUserData()
    const { isGuest } = useAuthStatus()
    const isInitialized = useSessionStore((state) => state.isInitialized)
    const { rankings, loadUserRankings } = useRankingStore()
    const { threads, polls, loadThreads, loadPolls } = useForumStore()
    const profileUsername = useProfileStore((state) => state.profile?.displayName)

    // Show loading state while data is being fetched
    const isLoading = !isInitialized || authLoading

    // Load the signed-in user's rankings, threads and polls. Guests have none (rankings
    // need an account, and the community section is not shown to them), so ask for nothing.
    useEffect(() => {
        if (!isInitialized) return
        const { getUserId, sessionType } = useSessionStore.getState()
        const userId = getUserId()

        if (sessionType !== 'authenticated' || !userId) {
            loadUserRankings(null)
            return
        }
        loadUserRankings(userId)
        loadThreads()
        loadPolls()
    }, [isInitialized, isGuest, loadUserRankings, loadThreads, loadPolls])

    const getUserId = useSessionStore((state) => state.getUserId)
    const currentUserId = getUserId()
    const [votedPolls, setVotedPolls] = useState<PollSummary[]>([])
    const [isLoadingVotedPolls, setIsLoadingVotedPolls] = useState(false)
    const [votedThreads, setVotedThreads] = useState<ThreadSummary[]>([])
    const [isLoadingVotedThreads, setIsLoadingVotedThreads] = useState(false)

    useEffect(() => {
        if (!currentUserId || isGuest) {
            setVotedPolls([])
            setIsLoadingVotedPolls(false)
            return
        }

        let isMounted = true
        const fetchVotedPolls = async () => {
            setIsLoadingVotedPolls(true)
            try {
                // Use the Turso-backed API. ?voted=true returns polls the user has voted on.
                // authenticatedFetch sends credentials (session cookie) automatically.
                const res = await authenticatedFetch(`/api/polls/user/${currentUserId}?voted=true`)
                if (!res.ok) {
                    throw new Error('Failed to load voted polls')
                }
                const json = await res.json()

                if (!isMounted) return

                // The ?voted=true route returns PollRowWithVote[]; votedAt is not
                // on the poll row itself (it lives in the vote row) so we set it null.
                const polls: PollSummary[] = ((json.polls as PollRowWithVote[]) ?? []).map((p) => ({
                    id: p.id,
                    question: p.question,
                    category: p.category,
                    userId: p.userId,
                    userName: p.userName ?? 'Anonymous',
                    userAvatar: p.userAvatar ?? undefined,
                    totalVotes: p.totalVotes,
                    isMultipleChoice: p.isMultipleChoice,
                    allowAddOptions: p.allowAddOptions,
                    options: p.options.map((opt) => ({
                        id: opt.id,
                        text: opt.text,
                        votes: opt.votes,
                        percentage: opt.percentage,
                    })),
                    createdAt: timestampToNumber(p.createdAt),
                    expiresAt: timestampToNumber(p.expiresAt),
                    votedAt: null,
                }))

                setVotedPolls(polls)
            } catch (error) {
                console.error('Failed to load voted polls:', error)
                if (isMounted) {
                    setVotedPolls([])
                }
            } finally {
                if (isMounted) {
                    setIsLoadingVotedPolls(false)
                }
            }
        }

        fetchVotedPolls()

        return () => {
            isMounted = false
        }
    }, [currentUserId, isGuest])

    // Fetch threads the user has liked (voted on).
    // The public-profile API aggregates these in forum.threadsVoted - use it for
    // the own-profile view too, since it already reads from Turso (thread_likes join).
    useEffect(() => {
        if (!currentUserId || isGuest) {
            setVotedThreads([])
            setIsLoadingVotedThreads(false)
            return
        }

        let isMounted = true
        const fetchVotedThreads = async () => {
            setIsLoadingVotedThreads(true)
            try {
                const res = await fetch(`/api/public-profile/${currentUserId}`)
                if (!res.ok) {
                    throw new Error('Failed to load voted threads')
                }
                const json = await res.json()

                if (!isMounted) return

                const threadsVoted: ThreadSummary[] = json.forum?.threadsVoted ?? []
                setVotedThreads(threadsVoted)
            } catch (error) {
                console.error('Failed to load voted threads:', error)
                if (isMounted) {
                    setVotedThreads([])
                }
            } finally {
                if (isMounted) {
                    setIsLoadingVotedThreads(false)
                }
            }
        }

        fetchVotedThreads()

        return () => {
            isMounted = false
        }
    }, [currentUserId, isGuest])

    // Memoize filtered arrays and convert to summary types
    const userThreads = useMemo(
        () =>
            threads
                .filter((thread) => thread.userId === currentUserId)
                .map((thread) => ({
                    id: thread.id,
                    title: thread.title,
                    content: thread.content,
                    category: thread.category,
                    userId: thread.userId,
                    userName: thread.userName,
                    userAvatar: thread.userAvatar,
                    likes: thread.likes,
                    views: thread.views,
                    replyCount: thread.replyCount,
                    createdAt: timestampToNumber(thread.createdAt),
                    updatedAt: timestampToNumber(thread.updatedAt),
                    lastReplyAt: thread.lastReplyAt ? timestampToNumber(thread.lastReplyAt) : null,
                    lastReplyBy: thread.lastReplyBy,
                    tags: thread.tags,
                    isPinned: thread.isPinned,
                })),
        [threads, currentUserId]
    )
    const userPolls = useMemo(
        () =>
            polls
                .filter((poll) => poll.userId === currentUserId)
                .map((poll) => ({
                    id: poll.id,
                    question: poll.question,
                    category: poll.category,
                    userId: poll.userId,
                    userName: poll.userName,
                    userAvatar: poll.userAvatar,
                    totalVotes: poll.totalVotes,
                    isMultipleChoice: poll.isMultipleChoice,
                    allowAddOptions: poll.allowAddOptions,
                    options: poll.options.map((opt) => ({
                        id: opt.id,
                        text: opt.text,
                        votes: opt.votes,
                        percentage: opt.percentage,
                    })),
                    createdAt: timestampToNumber(poll.createdAt),
                    expiresAt: timestampToNumber(poll.expiresAt),
                    votedAt: null,
                })),
        [polls, currentUserId]
    )

    const userName = isGuest ? 'Guest' : user?.displayName || user?.email?.split('@')[0] || 'User'
    const userInitials = userName
        .split(' ')
        .map((n) => n[0])
        .join('')
        .toUpperCase()
        .slice(0, 2)

    const likedContent = userData.likedMovies || []
    const watchHistory = useWatchHistoryStore((state) => state.history)
    const watchHistoryPreview = watchHistory.slice(0, 6).map((entry) => entry.content)
    // Filter collections: exclude system collections and empty manual/ai-generated collections
    // TMDB genre-based collections are always shown (content is fetched dynamically)
    const collections = (userData.userCreatedWatchlists || []).filter((c) => {
        if (c.isSystemCollection) return false
        // TMDB genre-based collections don't store items, they fetch dynamically
        if (c.collectionType === 'tmdb-genre') return true
        // Manual and AI-generated collections must have items
        return c.items && c.items.length > 0
    })

    // Show loading screen while data is being fetched
    if (isLoading) {
        return (
            <div className="min-h-screen bg-black">
                <div className="flex items-center justify-center min-h-screen">
                    <PageLoader inline message="Loading your profile data..." />
                </div>
            </div>
        )
    }

    return (
        <div className="relative min-h-screen bg-black overflow-x-clip">
            {/* Navigation Header */}
            <Header />

            {/* Atmospheric Background - Fixed */}
            <div className="fixed inset-0 pointer-events-none">
                <div className="absolute inset-0 bg-black" />
                <div className="absolute top-0 left-1/2 -translate-x-1/2 w-full h-[800px] bg-gradient-radial from-brand-900/20 via-transparent to-transparent opacity-50" />
                <div className="absolute inset-0 bg-gradient-radial from-transparent via-transparent to-black opacity-60" />
            </div>

            {/* Content Container - with padding for fixed header and sub-nav */}
            <div className="relative z-10 pt-24 sm:pt-32 md:pt-40 lg:pt-52">
                {/* Cinematic Hero Header */}
                <div className="relative overflow-hidden">
                    {/* Animated Background Gradients */}
                    <div className="absolute inset-0 bg-gradient-to-br from-black via-zinc-900/80 to-black" />
                    <div
                        className="absolute inset-0 bg-gradient-to-t from-brand-900/20 via-brand-950/10 to-black/50 animate-pulse"
                        style={{ animationDuration: '4s' }}
                    />
                    <div className="absolute inset-0 bg-gradient-radial from-brand-500/10 via-brand-900/5 to-transparent" />

                    {/* Soft edge vignetting */}
                    <div className="absolute inset-0 bg-gradient-to-b from-black/80 via-transparent to-black/80" />
                    <div className="absolute inset-0 bg-gradient-to-r from-black/60 via-transparent to-black/60" />

                    {/* Hero Content */}
                    <div className="relative z-10 flex flex-col items-center justify-start px-6 pt-8 pb-12">
                        {/* Guest Mode Notification */}
                        {isInitialized && isGuest && (
                            <div className="mb-8 w-full max-w-2xl">
                                <GuestModeNotification align="center" />
                            </div>
                        )}

                        {/* Avatar and Username inline */}
                        <div className="flex items-center gap-6 mb-2">
                            {/* Avatar with atmospheric glow */}
                            <div className="relative group transition-transform duration-300 hover:-translate-y-1">
                                {/* Ambient glow behind avatar */}
                                <div className="absolute -inset-4 bg-gradient-to-br from-brand-500/30 via-brand-600/20 to-brand-800/30 rounded-full blur-2xl opacity-60 group-hover:opacity-100 transition-opacity duration-300" />

                                {/* Avatar container with rim light */}
                                <div className="relative">
                                    {/* Rim light effect */}
                                    <div className="absolute -inset-1 bg-gradient-to-br from-brand-400/40 via-brand-500/30 to-brand-700/40 rounded-full blur-sm opacity-80 group-hover:opacity-100 transition-opacity" />

                                    {user?.photoURL ? (
                                        <img
                                            src={user.photoURL}
                                            alt={userName}
                                            className="relative w-24 h-24 sm:w-28 sm:h-28 lg:w-32 lg:h-32 rounded-full object-cover ring-2 ring-brand-500/50 group-hover:ring-brand-400/70 transition-all duration-300 shadow-[0_0_30px_rgba(229,9,20,0.3)]"
                                            referrerPolicy="no-referrer"
                                            onError={(e) => {
                                                e.currentTarget.style.display = 'none'
                                                const fallbackDiv = e.currentTarget
                                                    .nextElementSibling as HTMLElement
                                                if (fallbackDiv) fallbackDiv.style.display = 'flex'
                                            }}
                                        />
                                    ) : null}
                                    <div
                                        className="relative w-24 h-24 sm:w-28 sm:h-28 lg:w-32 lg:h-32 rounded-full bg-gradient-to-br from-brand-500 via-brand-600 to-brand-800 flex items-center justify-center ring-2 ring-brand-500/50 group-hover:ring-brand-400/70 transition-all duration-300 shadow-[0_0_30px_rgba(229,9,20,0.3)]"
                                        style={{ display: user?.photoURL ? 'none' : 'flex' }}
                                    >
                                        <span className="text-3xl sm:text-4xl lg:text-5xl font-bold text-white drop-shadow-[0_2px_4px_rgba(0,0,0,0.5)]">
                                            {userInitials}
                                        </span>
                                    </div>
                                </div>
                            </div>

                            {/* Username with glow */}
                            <h1 className="text-3xl sm:text-4xl lg:text-5xl font-black text-white text-center tracking-tight">
                                <span className="bg-gradient-to-r from-brand-100 via-white to-brand-100 bg-clip-text text-transparent drop-shadow-[0_4px_8px_rgba(0,0,0,0.5)]">
                                    {userName}
                                </span>
                            </h1>
                        </div>

                        {/* Email with subtle glow */}
                        {user?.email && (
                            <p className="text-gray-400 text-base sm:text-lg mb-6 text-center">
                                {user.email}
                            </p>
                        )}

                        {/* Action Buttons - Glassmorphic pills */}
                        <div className="flex items-center justify-center gap-4 flex-wrap">
                            <Link
                                href="/settings/profile"
                                className="group relative px-6 py-3 rounded-full font-bold text-sm transition-all duration-300"
                            >
                                {/* Button glow */}
                                <div className="absolute inset-0 bg-gradient-to-r from-zinc-700/50 to-zinc-600/50 rounded-full opacity-0 group-hover:opacity-100 blur-lg transition-opacity" />

                                <div className="relative flex items-center gap-2 px-4 py-2 bg-zinc-900/60 backdrop-blur-lg text-white rounded-full border border-zinc-700/50 group-hover:border-zinc-600 group-hover:bg-zinc-800/60 transition-all shadow-lg">
                                    <PencilIcon className="w-4 h-4 text-gray-400 group-hover:text-white transition-colors" />
                                    <span>Edit Profile</span>
                                </div>
                            </Link>

                            {/* View Public Profile Button - Auth only */}
                            {!isGuest && currentUserId && (
                                <Link
                                    href={`/users/${profileUsername || currentUserId}`}
                                    className="group relative px-6 py-3 rounded-full font-bold text-sm transition-all duration-300"
                                >
                                    {/* Button glow */}
                                    <div className="absolute inset-0 bg-gradient-to-r from-brand-500/30 to-brand-700/30 rounded-full opacity-0 group-hover:opacity-100 blur-lg transition-opacity" />

                                    <div className="relative flex items-center gap-2 px-4 py-2 bg-brand-500/10 backdrop-blur-lg text-brand-400 rounded-full border border-brand-500/30 group-hover:border-brand-400/50 group-hover:bg-brand-500/20 group-hover:text-brand-300 transition-all shadow-lg shadow-brand-500/10">
                                        <EyeIcon className="w-4 h-4" />
                                        <span>View Public Profile</span>
                                    </div>
                                </Link>
                            )}
                        </div>
                    </div>
                </div>

                {/* Main Content Area - constrained width like SubPageLayout */}
                <div className="px-4 sm:px-6 md:px-8 lg:px-16 py-8">
                    <div className="max-w-[1800px] mx-auto space-y-8">
                        {/* Bento Grid Layout - Liked & Watch History */}
                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                            <LikedContentSection likedContent={likedContent} />
                            <WatchHistorySection
                                watchHistoryPreview={watchHistoryPreview}
                                totalCount={watchHistory.length}
                            />
                        </div>

                        {/* Rankings & Collections - Side by Side */}
                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                            <RankingsSection rankings={rankings} />
                            <CollectionsSection collections={collections} />
                        </div>

                        {/* Community Activity */}
                        {!isGuest && (
                            <ForumActivitySection
                                threads={userThreads}
                                threadsVoted={votedThreads}
                                pollsCreated={userPolls}
                                pollsVoted={votedPolls}
                                isLoadingVotedPolls={isLoadingVotedPolls}
                                isLoadingVotedThreads={isLoadingVotedThreads}
                            />
                        )}
                    </div>
                </div>
            </div>

            {/* Keyframe animations */}
            <style jsx>{`
                @keyframes fadeInUp {
                    from {
                        opacity: 0;
                        transform: translateY(20px);
                    }
                    to {
                        opacity: 1;
                        transform: translateY(0);
                    }
                }

                :global(.animate-fadeInUp) {
                    animation: fadeInUp 0.5s ease-out;
                }
            `}</style>
        </div>
    )
}
