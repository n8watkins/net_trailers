/**
 * RankingCard Component - Compact Cinematic Edition
 *
 * Displays a ranking in a compact card format with:
 * - Larger poster images (3 posters)
 * - Tighter spacing for more cards per row
 * - Soft neon rim glows on posters
 * - Hover lift animations
 * - Glassy dark surface
 * - Compact engagement icons
 */

'use client'

import { useState, type ReactNode } from 'react'
import Link from '@/components/common/Link'
import Image from 'next/image'
import { useRouter } from 'next/navigation'
import { Ranking } from '@/types/rankings'
import { getTitle, getPosterPath } from '@/typings'
import { HeartIcon, ChatBubbleLeftIcon, EyeIcon, FireIcon } from '@heroicons/react/24/outline'
import { HeartIcon as HeartSolidIcon } from '@heroicons/react/24/solid'
import { useRankingStore } from '@/stores/rankingStore'
import { useSessionStore } from '@/stores/sessionStore'
import useAuth from '@/hooks/useAuth'
import { formatDistanceToNow } from 'date-fns'
import type { Content } from '@/typings'
import { activateOnKey, FOCUS_RING } from '@/components/common/activateOnKey'

/** Poster that falls back to a quiet title tile when the image is missing or 404s. */
function RankingPoster({ content }: { content: Content }) {
    const [failed, setFailed] = useState(false)
    if (failed || !content.poster_path) {
        return (
            <div className="absolute inset-0 z-10 flex items-center justify-center rounded-md bg-zinc-800 p-2 text-center text-xs font-semibold text-gray-300 ring-1 ring-zinc-700">
                {getTitle(content)}
            </div>
        )
    }
    return (
        <Image
            src={getPosterPath(content)}
            alt={getTitle(content)}
            fill
            loading="lazy"
            sizes="110px"
            onError={() => setFailed(true)}
            className="object-cover rounded-md shadow-lg relative z-10 ring-1 ring-zinc-700 group-hover:ring-zinc-600 transition-all"
        />
    )
}

interface RankingCardProps {
    ranking: Ranking
    showAuthor?: boolean
    onLike?: (rankingId: string) => void
}

/** The author's name and avatar: a link only when their profile page is public. */
function AuthorLabel({
    ranking,
    className,
    children,
}: {
    ranking: Ranking
    className: string
    children: ReactNode
}) {
    if (!ranking.authorProfilePublic) return <div className={className}>{children}</div>
    return (
        <Link
            href={`/users/${ranking.userUsername || ranking.userId}`}
            onClick={(e) => e.stopPropagation()}
            className={`${className} hover:opacity-80 transition-opacity`}
        >
            {children}
        </Link>
    )
}

export function RankingCard({ ranking, showAuthor = true, onLike }: RankingCardProps) {
    const router = useRouter()
    const getUserId = useSessionStore((state) => state.getUserId)
    const userId = getUserId()
    const { user } = useAuth()
    const userName = user?.displayName || user?.email?.split('@')[0] || 'Anonymous'
    const { likeRanking, unlikeRanking, likes } = useRankingStore()

    // Check if current user liked this ranking
    const isLiked = userId
        ? likes.some((like) => like.rankingId === ranking.id && like.userId === userId)
        : false

    const handleCardClick = () => {
        router.push(`/rankings/${ranking.id}`)
    }

    const handleLike = async (e: React.MouseEvent) => {
        e.preventDefault()
        e.stopPropagation()

        if (isLiked) {
            await unlikeRanking(userId, ranking.id)
        } else {
            await likeRanking(userId, ranking.id, userName)
        }

        onLike?.(ranking.id)
    }

    // Get top 3 items to preview
    const topItems = ranking.rankedItems.slice(0, 3)

    return (
        <div
            role="link"
            tabIndex={0}
            aria-label={`Open ranking: ${ranking.title}`}
            onClick={handleCardClick}
            onKeyDown={activateOnKey(handleCardClick)}
            className={`group relative cursor-pointer rounded-xl transition-all duration-300 hover:scale-[1.02] hover:-translate-y-1 ${FOCUS_RING}`}
        >
            {/* Main card container - clean dark background */}
            <div className="relative bg-zinc-900 rounded-xl overflow-hidden border border-zinc-800 group-hover:border-zinc-700 transition-all duration-300 shadow-lg group-hover:shadow-xl">
                {/* Header with top 3 posters - Larger images */}
                {topItems.length > 0 && (
                    <div className="relative h-48 overflow-hidden bg-zinc-950">
                        {/* Posters container - Larger posters */}
                        <div className="absolute inset-0 flex justify-center items-center gap-2 px-3 py-3">
                            {topItems.map((item, index) => (
                                <div
                                    key={item.content.id}
                                    className="relative flex-1 max-w-[110px] h-[160px] transition-all duration-300 group-hover:scale-105"
                                    style={{
                                        transitionDelay: `${index * 30}ms`,
                                        transform: `translateY(${index === 1 ? '-3px' : '0'})`,
                                    }}
                                >
                                    <RankingPoster content={item.content} />
                                </div>
                            ))}
                        </div>

                        {/* Gradient fade to content */}
                        <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-zinc-900/95 via-zinc-900/50 to-transparent" />

                        {/* Trending badge */}
                        {ranking.likes > 50 && (
                            <div className="absolute top-2 left-2 px-2 py-1 bg-gradient-to-r from-orange-500 to-brand-400 rounded-full text-[10px] font-bold text-white flex items-center gap-1 shadow-md">
                                <FireIcon className="w-3 h-3" />
                                <span>HOT</span>
                            </div>
                        )}

                        {/* Item count badge */}
                        <div className="absolute top-2 right-2 px-2.5 py-1 bg-zinc-900/80 backdrop-blur-sm rounded-full text-xs font-semibold text-gray-300 border border-zinc-700/50">
                            {ranking.rankedItems.length} items
                        </div>
                    </div>
                )}

                {/* Content section - Compact */}
                <div className="relative z-20 p-3 space-y-2">
                    {/* Title */}
                    <h3 className="text-base font-bold text-white transition-colors duration-200 line-clamp-1 leading-tight">
                        {ranking.title}
                    </h3>

                    {/* Author + timestamp row */}
                    {showAuthor && (
                        <div className="flex items-center gap-2 text-xs">
                            <AuthorLabel
                                ranking={ranking}
                                className="flex min-w-0 items-center gap-1.5"
                            >
                                {ranking.userAvatar ? (
                                    <Image
                                        src={ranking.userAvatar}
                                        alt={ranking.userName || 'User'}
                                        width={18}
                                        height={18}
                                        loading="lazy"
                                        className="shrink-0 rounded-full ring-1 ring-zinc-700/50"
                                    />
                                ) : (
                                    <div className="w-[18px] h-[18px] shrink-0 rounded-full bg-gradient-to-br from-brand-500 to-brand-600 flex items-center justify-center text-[9px] font-bold text-white">
                                        {ranking.userName?.[0]?.toUpperCase() || '?'}
                                    </div>
                                )}
                                <span
                                    className={`text-gray-400 truncate ${
                                        ranking.authorProfilePublic
                                            ? 'hover:text-gray-200 transition-colors'
                                            : ''
                                    }`}
                                >
                                    {ranking.userName || 'Unknown'}
                                </span>
                            </AuthorLabel>
                            <span className="shrink-0 text-gray-600">•</span>
                            <span className="shrink-0 whitespace-nowrap text-gray-500">
                                {formatDistanceToNow(ranking.createdAt, { addSuffix: true })}
                            </span>
                        </div>
                    )}

                    {/* Stats row - Compact */}
                    <div className="flex items-center gap-4 pt-1 border-t border-zinc-800/50">
                        {/* Likes */}
                        <button
                            type="button"
                            onClick={handleLike}
                            aria-label={isLiked ? 'Unlike this ranking' : 'Like this ranking'}
                            aria-pressed={isLiked}
                            className="group/like flex items-center gap-1 transition-all duration-200 hover:scale-105"
                        >
                            {isLiked ? (
                                <HeartSolidIcon className="w-4 h-4 text-red-500" />
                            ) : (
                                <HeartIcon className="w-4 h-4 text-gray-500 group-hover/like:text-red-400 transition-colors" />
                            )}
                            <span
                                className={`text-xs font-medium transition-colors ${
                                    isLiked
                                        ? 'text-brand-300'
                                        : 'text-gray-500 group-hover/like:text-brand-300'
                                }`}
                            >
                                {ranking.likes}
                            </span>
                        </button>

                        {/* Comments */}
                        <div className="group/comments flex items-center gap-1 transition-all duration-200 hover:scale-105">
                            <ChatBubbleLeftIcon className="w-4 h-4 text-gray-500 group-hover/comments:text-blue-400 transition-colors" />
                            <span className="text-xs font-medium text-gray-500 group-hover/comments:text-blue-400 transition-colors">
                                {ranking.comments}
                            </span>
                        </div>

                        {/* Views */}
                        <div className="group/views flex items-center gap-1 transition-all duration-200 hover:scale-105">
                            <EyeIcon className="w-4 h-4 text-gray-500 group-hover/views:text-cyan-400 transition-colors" />
                            <span className="text-xs font-medium text-gray-500 group-hover/views:text-cyan-400 transition-colors">
                                {ranking.views}
                            </span>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    )
}
