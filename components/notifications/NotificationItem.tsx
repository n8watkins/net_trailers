/**
 * NotificationItem Component
 *
 * Displays a single notification with icon, content, and actions
 */

'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Notification } from '../../types/notifications'
import { useNotificationStore } from '../../stores/notificationStore'
import { useSessionStore } from '../../stores/sessionStore'
import { useModalStore } from '../../stores/modalStore'
import { Content } from '../../typings'

interface NotificationItemProps {
    notification: Notification
}

export default function NotificationItem({ notification }: NotificationItemProps) {
    const router = useRouter()
    const getUserId = useSessionStore((state) => state.getUserId)
    const userId = getUserId()
    const { markNotificationAsRead, closePanel } = useNotificationStore()
    const { openModal } = useModalStore()
    const [isLoading, setIsLoading] = useState(false)

    // Format timestamp
    const getTimeAgo = (timestamp: number): string => {
        const now = Date.now()
        const diff = now - timestamp
        const seconds = Math.floor(diff / 1000)
        const minutes = Math.floor(seconds / 60)
        const hours = Math.floor(minutes / 60)
        const days = Math.floor(hours / 24)

        if (days > 0) return `${days}d ago`
        if (hours > 0) return `${hours}h ago`
        if (minutes > 0) return `${minutes}m ago`
        return 'Just now'
    }

    const isSocial = (type: Notification['type']) =>
        type === 'ranking_comment' ||
        type === 'ranking_like' ||
        type === 'forum_reply' ||
        type === 'forum_like'

    // Check if notification is clickable (has content, action URL, or ranking)
    const isClickable =
        !!(notification.contentId && notification.mediaType) ||
        !!notification.actionUrl ||
        (!!(notification.type === 'ranking_comment' || notification.type === 'ranking_like') &&
            notification.rankingId)

    // Handle notification click
    const handleClick = async () => {
        if (!userId || isLoading) return

        // Mark as read if unread (don't await - let it happen in background)
        if (!notification.isRead) {
            markNotificationAsRead(userId, notification.id).catch(console.error)
        }

        // Handle social notifications - navigate to ranking detail page
        if (
            (notification.type === 'ranking_comment' || notification.type === 'ranking_like') &&
            notification.rankingId
        ) {
            closePanel()
            router.push(`/rankings/${notification.rankingId}`)
            return
        }

        // If notification has contentId and mediaType, open the content modal
        if (notification.contentId && notification.mediaType) {
            setIsLoading(true)

            // Create abort controller with 10 second timeout
            const controller = new AbortController()
            const timeoutId = setTimeout(() => controller.abort(), 10000)

            try {
                const url = `/api/movies/details/${notification.contentId}?media_type=${notification.mediaType}`
                const response = await fetch(url, { signal: controller.signal })

                clearTimeout(timeoutId)

                if (response.ok) {
                    const content: Content = await response.json()
                    closePanel()
                    openModal(content, true, false) // autoPlay=true, autoPlayWithSound=false
                    setIsLoading(false)
                    return
                }
            } catch {
                clearTimeout(timeoutId)
                // Silently handle errors - user will see loading state end
            }

            setIsLoading(false)
        }

        // Fallback: Navigate to action URL if provided
        if (notification.actionUrl) {
            closePanel()
            router.push(notification.actionUrl)
        }
    }

    // Get category label based on notification type
    const getCategoryLabel = () => {
        switch (notification.type) {
            case 'trending_update':
                return 'Now Trending 🔥'
            case 'new_release':
                return 'New Release'
            case 'collection_update':
                return 'Collection Update'
            case 'system':
                return 'System'
            case 'ranking_comment':
                return 'New Comment 💬'
            case 'ranking_like':
                return 'New Likes ❤️'
            case 'forum_reply':
                return 'New Reply 💬'
            case 'forum_like':
                return 'New Like ❤️'
            default:
                return 'Notification'
        }
    }

    // Extract content title from notification title (remove prefix if present)
    const getContentTitle = () => {
        // For social notifications, use the ranking or thread title
        if (notification.type === 'ranking_comment' || notification.type === 'ranking_like') {
            return notification.rankingTitle || notification.title || 'Your Ranking'
        }
        if (notification.type === 'forum_reply' || notification.type === 'forum_like') {
            return notification.title || 'Your Post'
        }

        // Remove any category prefix from the title
        const prefixes = [
            'Now Trending:',
            'Now Trending 🔥:',
            'New Release:',
            'Collection Update:',
            'System:',
        ]

        let title = notification.title || ''
        for (const prefix of prefixes) {
            if (title.startsWith(prefix)) {
                title = title.replace(prefix, '').trim()
                break
            }
        }

        return title
    }

    // Get social notification details
    const getSocialDetails = () => {
        // Notifications made by the server carry their own sentence.
        if (isSocial(notification.type) && notification.message) return null

        if (notification.type === 'ranking_comment') {
            const commenterName = notification.commenterName
            const commentText = notification.commentText
            const isReply = notification.isReply

            if (isReply && commenterName) {
                return `${commenterName} replied to a comment on your ranking`
            }
            if (commentText) {
                return `"${commentText}"`
            }
            if (commenterName) {
                return `${commenterName} commented on your ranking`
            }
            return 'Someone commented on your ranking'
        }

        if (notification.type === 'ranking_like') {
            const likerNames = notification.likerNames

            if (likerNames && likerNames.length > 0) {
                if (likerNames.length === 1) {
                    return `${likerNames[0]} liked your ranking`
                } else if (likerNames.length === 2) {
                    return `${likerNames[0]} and ${likerNames[1]} liked your ranking`
                } else if (likerNames.length === 3) {
                    return `${likerNames[0]}, ${likerNames[1]}, and ${likerNames[2]} liked your ranking`
                } else {
                    return `${likerNames[0]}, ${likerNames[1]}, and ${likerNames.length - 2} others liked your ranking`
                }
            }
            return 'Someone liked your ranking'
        }

        return null
    }

    const categoryLabel = getCategoryLabel()
    const contentTitle = getContentTitle()
    const socialDetails = getSocialDetails()

    return (
        <div
            className={`group relative flex gap-3 sm:gap-4 md:gap-6 border-b border-gray-800/50 p-3 sm:p-4 md:p-6 transition-all duration-200 ${
                isClickable
                    ? isLoading
                        ? 'cursor-wait opacity-70'
                        : 'cursor-pointer hover:bg-brand-900/40'
                    : 'cursor-default'
            } ${
                !notification.isRead
                    ? 'bg-gradient-to-r from-brand-800/50 via-brand-900/30 to-brand-900/10'
                    : 'bg-transparent opacity-70'
            }`}
            onClick={handleClick}
        >
            {/* Poster image (left side) */}
            {notification.imageUrl && (
                <div className="flex-shrink-0">
                    <img
                        src={notification.imageUrl}
                        alt=""
                        className="h-24 w-16 sm:h-32 sm:w-20 md:h-40 md:w-28 rounded object-cover ring-1 ring-brand-800/30"
                    />
                </div>
            )}

            {/* Text content (right side) */}
            <div className="flex min-w-0 flex-1 flex-col justify-start gap-3">
                {/* Header: Category + Timestamp */}
                <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium text-brand-300">{categoryLabel}</span>
                    <time
                        className="flex-shrink-0 text-sm text-gray-300 font-medium"
                        dateTime={new Date(notification.createdAt).toISOString()}
                    >
                        {getTimeAgo(notification.createdAt)}
                    </time>
                </div>

                {/* Content Title - for social notifications, this is the ranking title */}
                <h4
                    className={`line-clamp-2 text-lg font-semibold leading-snug ${
                        notification.isRead ? 'text-gray-300' : 'text-white'
                    }`}
                >
                    {contentTitle}
                </h4>

                {/* Social notification details or regular message */}
                {socialDetails ? (
                    <p className="text-base text-gray-300 line-clamp-3 italic">{socialDetails}</p>
                ) : (
                    notification.message && (
                        <p className="text-base text-gray-300 line-clamp-2">
                            {notification.message}
                        </p>
                    )
                )}
            </div>
        </div>
    )
}
