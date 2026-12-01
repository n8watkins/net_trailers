/**
 * Forum Types
 *
 * Type definitions for community forum features including
 * discussion threads, polls, and enhanced user profiles.
 *
 * All timestamp fields use epoch-millisecond numbers (Date.now() compatible).
 * The Firestore Timestamp type has been removed as part of the Firebase→Turso
 * migration.
 */

// Forum Categories
export type ForumCategory =
    'general' | 'movies' | 'tv-shows' | 'recommendations' | 'rankings' | 'announcements'

export interface CategoryInfo {
    id: ForumCategory
    name: string
    description: string
    icon: string
    color: string
}

// Discussion Thread
export interface Thread {
    id: string
    title: string
    content: string
    category: ForumCategory
    userId: string
    userName: string
    userAvatar?: string
    createdAt: number
    updatedAt: number
    isPinned: boolean
    isLocked: boolean
    views: number
    replyCount: number
    lastReplyAt?: number
    lastReplyBy?: {
        userId: string
        userName: string
    }
    tags?: string[]
    likes: number
    images?: string[] // Image URLs uploaded with the thread
}

// Thread Reply
export interface ThreadReply {
    id: string
    threadId: string
    content: string
    userId: string
    userName: string
    userAvatar?: string
    createdAt: number
    updatedAt?: number
    isEdited: boolean
    likes: number
    // For nested replies
    parentReplyId?: string
    mentions?: string[] // userIds mentioned in reply
    images?: string[] // Image URLs uploaded with the reply
}

// Poll
export interface Poll {
    id: string
    question: string
    description?: string // Legacy - no longer used in new polls
    category: ForumCategory
    userId: string
    userName: string
    userAvatar?: string
    createdAt: number
    expiresAt?: number // Legacy - no longer used in new polls
    options: PollOption[]
    totalVotes: number
    isMultipleChoice: boolean // Legacy - always false for new polls
    allowAddOptions: boolean // Legacy - always false
    isHidden?: boolean // Owner can hide poll from public view
    tags?: string[]
}

export interface PollOption {
    id: string
    text: string
    votes: number
    percentage: number
}

export interface PollVote {
    id: string
    pollId: string
    userId: string
    optionIds: string[] // Can be multiple if poll allows
    votedAt: number
}

// Thread summary for profile pages
export interface ThreadSummary {
    id: string
    title: string
    content: string
    category: ForumCategory
    userId: string
    userName: string
    userAvatar?: string
    likes: number
    views: number
    replyCount: number
    isPinned?: boolean
    isLocked?: boolean
    createdAt: number | null
    updatedAt: number | null
    lastReplyAt?: number | null
    lastReplyBy?: {
        userId: string
        userName: string
    }
    tags?: string[]
}

// Poll summary for profile pages
export interface PollSummary {
    id: string
    question: string
    category: ForumCategory
    userId: string
    userName: string
    userAvatar?: string
    totalVotes: number
    isMultipleChoice: boolean
    allowAddOptions: boolean
    options: PollOptionSummary[]
    createdAt: number | null
    expiresAt: number | null
    votedAt?: number | null
}

// Poll option summary (without percentage calculation needed)
export interface PollOptionSummary {
    id: string
    text: string
    votes: number
    percentage?: number
}

// Thread Like
export interface ThreadLike {
    id: string
    threadId: string
    userId: string
    createdAt: number
}

// Reply Like
export interface ReplyLike {
    id: string
    replyId: string
    userId: string
    createdAt: number
}

// Forum Sorting Options
export type ForumSortBy = 'recent' | 'popular' | 'most-replied' | 'trending'

// Forum Filter State
export interface ForumFilters {
    category: ForumCategory | 'all'
    sortBy: ForumSortBy
    searchQuery: string
    tags: string[]
}

// Report/Flag Content
export type ReportReason =
    'spam' | 'harassment' | 'inappropriate' | 'misinformation' | 'off-topic' | 'other'

export type ReportContentType = 'thread' | 'reply' | 'poll'

export interface ContentReport {
    id: string
    contentId: string
    contentType: ReportContentType
    reportedBy: string
    reporterName: string
    reason: ReportReason
    details?: string
    createdAt: number
    status: 'pending' | 'reviewed' | 'resolved' | 'dismissed'
    reviewedBy?: string
    reviewedAt?: number
}
