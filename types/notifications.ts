/**
 * Notification System Types
 *
 * Defines data structures for in-app notifications.
 * Supports different notification types with metadata and actions.
 */

/**
 * Notification types
 */
export type NotificationType =
    | 'collection_update' // New content added to followed collection
    | 'new_release' // Movie/show from watchlist released
    | 'trending_update' // New content entered trending
    | 'system' // App updates, announcements
    | 'ranking_comment' // Comment on user's ranking
    | 'ranking_like' // Like on user's ranking
    | 'forum_reply' // Reply to user's thread or reply
    | 'forum_like' // Like on user's thread or reply

/** Every notification type, in display order. */
export const NOTIFICATION_TYPES: readonly NotificationType[] = [
    'collection_update',
    'new_release',
    'trending_update',
    'system',
    'ranking_comment',
    'ranking_like',
    'forum_reply',
    'forum_like',
]

/** The types the single "likes, comments and replies" switch controls. */
export const SOCIAL_NOTIFICATION_TYPES: readonly NotificationType[] = [
    'ranking_comment',
    'ranking_like',
    'forum_reply',
    'forum_like',
]

/**
 * Notification
 *
 * Represents a single notification for a user.
 * Stored in the Turso `notifications` table
 */
export interface Notification {
    /** Unique notification ID */
    id: string

    /** User ID this notification belongs to */
    userId: string

    /** Type of notification */
    type: NotificationType

    /** Notification title (short) */
    title: string

    /** Notification message (detailed) */
    message: string

    /** Related TMDB content ID (if applicable) */
    contentId?: number

    /** Media type for content (movie or tv) */
    mediaType?: 'movie' | 'tv'

    /** Related collection ID (if applicable) */
    collectionId?: string

    /** Share ID (for share_activity notifications) */
    shareId?: string

    /** Deep link URL (e.g., /collections/{id}, /shared/{shareId}) */
    actionUrl?: string

    /** Poster image URL for visual appeal */
    imageUrl?: string

    /** Whether notification has been read */
    isRead: boolean

    /** Creation timestamp */
    createdAt: number

    /** Expiration timestamp (auto-delete old notifications) */
    expiresAt?: number

    // Social notification fields (ranking_*, forum_*)
    /** Ranking ID for social notifications */
    rankingId?: string

    /** Ranking title for social notifications */
    rankingTitle?: string

    /** Commenter name for ranking_comment notifications */
    commenterName?: string

    /** Comment text for ranking_comment notifications */
    commentText?: string

    /** Comment ID for ranking_comment notifications */
    commentId?: string

    /** Whether comment is a reply for ranking_comment notifications */
    isReply?: boolean

    /** Parent comment text for reply notifications */
    parentCommentText?: string

    /** Array of liker names for ranking_like notifications */
    likerNames?: string[]

    /** Thread ID for forum notifications */
    threadId?: string

    /** Name of the person who acted (display name or username, never an email) */
    actorName?: string
}

/**
 * Notification creation request
 */
export interface CreateNotificationRequest {
    type: NotificationType
    title: string
    message: string
    contentId?: number
    mediaType?: 'movie' | 'tv'
    collectionId?: string
    shareId?: string
    actionUrl?: string
    imageUrl?: string
    expiresIn?: number // Days until expiration (default: 30)

    // Social fields, set by the server only (the client create route ignores them)
    rankingId?: string
    rankingTitle?: string
    commenterName?: string
    commentText?: string
    commentId?: string
    isReply?: boolean
    parentCommentText?: string
    likerNames?: string[]
    threadId?: string
    actorName?: string
}

/**
 * Notification statistics
 */
export interface NotificationStats {
    /** Total notifications */
    total: number

    /** Unread notifications */
    unread: number

    /** Notifications by type */
    byType: Record<NotificationType, number>

    /** Most recent notification */
    mostRecent?: Notification
}

/**
 * Notification preferences.
 *
 * Notifications are in-app only: the site sends no notification emails, so
 * there is no email switch. Older saved preferences may still carry `email`
 * and `emailDigest`; nothing reads them for notifications (admin emails still
 * read `email`, see lib/admin/recipients.ts).
 */
export interface NotificationPreferences {
    /** Enable in-app notifications (the master switch) */
    inApp: boolean

    /** Enable push notifications */
    push: boolean

    /** Notification types to receive */
    types: {
        collection_update: boolean
        new_release: boolean
        trending_update: boolean
        system: boolean
        /** Likes, comments and replies on the user's rankings and forum posts. Missing means on. */
        social?: boolean
    }

    /** Legacy: stored by older versions, no longer used for notifications. */
    email?: boolean

    /** Legacy: stored by older versions, no longer used. */
    emailDigest?: 'instant' | 'daily' | 'weekly' | 'never'
}

/**
 * Default notification preferences
 */
export const DEFAULT_NOTIFICATION_PREFERENCES: NotificationPreferences = {
    inApp: true,
    push: false, // Disabled by default (not implemented yet)
    types: {
        collection_update: true,
        new_release: true,
        trending_update: false, // Disabled by default (opt-in required)
        system: true,
        social: true,
    },
}

/**
 * Notification constraints
 */
export const NOTIFICATION_CONSTRAINTS = {
    /** Maximum notifications to keep per user */
    MAX_NOTIFICATIONS: 100,

    /** Default expiration (days) */
    DEFAULT_EXPIRATION_DAYS: 30,

    /** Fetch limit for notification list */
    FETCH_LIMIT: 50,

    /** Auto-cleanup threshold (days) */
    CLEANUP_THRESHOLD_DAYS: 60,
} as const

/**
 * Notification icons/colors by type
 */
export const NOTIFICATION_META = {
    collection_update: {
        icon: 'SparklesIcon', // HeroIcon name
        color: 'text-purple-500',
        bgColor: 'bg-purple-600/20',
    },
    new_release: {
        icon: 'FilmIcon',
        color: 'text-blue-500',
        bgColor: 'bg-blue-600/20',
    },
    trending_update: {
        icon: 'FireIcon',
        color: 'text-orange-500',
        bgColor: 'bg-orange-600/20',
    },
    system: {
        icon: 'BellIcon',
        color: 'text-gray-500',
        bgColor: 'bg-gray-600/20',
    },
    ranking_comment: {
        icon: 'ChatBubbleLeftIcon',
        color: 'text-green-500',
        bgColor: 'bg-green-600/20',
    },
    ranking_like: {
        icon: 'HeartIcon',
        color: 'text-red-500',
        bgColor: 'bg-red-600/20',
    },
    forum_reply: {
        icon: 'ChatBubbleLeftIcon',
        color: 'text-green-500',
        bgColor: 'bg-green-600/20',
    },
    forum_like: {
        icon: 'HeartIcon',
        color: 'text-red-500',
        bgColor: 'bg-red-600/20',
    },
} as const
