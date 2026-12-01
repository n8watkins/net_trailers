/**
 * POST /api/notifications/create
 *
 * Client-triggered notification creation. In practice, notifications are
 * typically created by server-side code (cron jobs, ranking comment handlers)
 * directly via db/queries/notifications.ts. This endpoint exists to support
 * the legacy store action `notificationStore.createNotification()` which
 * lets a user create a notification for themselves (e.g. for testing / demo).
 *
 * The userId is ALWAYS taken from the Auth.js session - the body's `userId`
 * field is ignored. A user can only create notifications for themselves.
 *
 * Request body: CreateNotificationRequest fields (type, title, message, etc.)
 *
 * Response:
 *   { success: true, notification: Notification }
 */

import { NextRequest, NextResponse } from 'next/server'

import { withAuth } from '@/lib/auth-middleware'
import { createNotification } from '@/db/queries/notifications'
import { consumeLimits, tooManyRequests } from '@/lib/durableLimit'
import type { CreateNotificationRequest } from '@/types/notifications'

const VALID_TYPES = new Set([
    'collection_update',
    'new_release',
    'trending_update',
    'system',
    'ranking_comment',
    'ranking_like',
])

const MAX_TITLE_LENGTH = 120
const MAX_MESSAGE_LENGTH = 500
const MAX_ID_LENGTH = 200
const MAX_URL_LENGTH = 500
const MAX_EXPIRES_IN_DAYS = 365

/** The bell shows imageUrl in an <img>: only a short https address is accepted. */
function isSafeImageUrl(value: unknown): value is string {
    if (typeof value !== 'string' || value.length > MAX_URL_LENGTH) return false
    try {
        return new URL(value).protocol === 'https:'
    } catch {
        return false
    }
}

export const POST = withAuth(async (request: NextRequest, userId: string) => {
    let body: unknown
    try {
        body = await request.json()
    } catch {
        return NextResponse.json({ success: false, error: 'Invalid JSON body' }, { status: 400 })
    }

    if (!body || typeof body !== 'object') {
        return NextResponse.json(
            { success: false, error: 'Request body must be an object' },
            { status: 400 }
        )
    }

    const b = body as Record<string, unknown>

    if (typeof b.type !== 'string' || !VALID_TYPES.has(b.type)) {
        return NextResponse.json(
            { success: false, error: `Invalid or missing field: type` },
            { status: 400 }
        )
    }

    if (typeof b.title !== 'string' || b.title.trim() === '') {
        return NextResponse.json(
            { success: false, error: 'Missing required field: title' },
            { status: 400 }
        )
    }

    if (typeof b.message !== 'string' || b.message.trim() === '') {
        return NextResponse.json(
            { success: false, error: 'Missing required field: message' },
            { status: 400 }
        )
    }

    let imageUrl: string | undefined
    if (b.imageUrl !== undefined) {
        if (!isSafeImageUrl(b.imageUrl)) {
            return NextResponse.json(
                { success: false, error: 'imageUrl must be an https address' },
                { status: 400 }
            )
        }
        imageUrl = b.imageUrl
    }

    let expiresIn: number | undefined
    if (b.expiresIn !== undefined) {
        if (
            typeof b.expiresIn !== 'number' ||
            !Number.isInteger(b.expiresIn) ||
            b.expiresIn < 1 ||
            b.expiresIn > MAX_EXPIRES_IN_DAYS
        ) {
            return NextResponse.json(
                {
                    success: false,
                    error: `expiresIn must be a whole number of days from 1 to ${MAX_EXPIRES_IN_DAYS}`,
                },
                { status: 400 }
            )
        }
        expiresIn = b.expiresIn
    }

    // Ordinary use creates none of these from the browser; this only stops a flood.
    const limited = await consumeLimits([
        { key: `create-notification:${userId}`, limit: 30, window: { ms: 60 * 60 * 1000 } },
    ])
    if (!limited.allowed) return tooManyRequests(limited)

    const notificationRequest: CreateNotificationRequest = {
        type: b.type as CreateNotificationRequest['type'],
        title: b.title.trim().slice(0, MAX_TITLE_LENGTH),
        message: b.message.trim().slice(0, MAX_MESSAGE_LENGTH),
        ...(typeof b.contentId === 'number' &&
            Number.isInteger(b.contentId) && { contentId: b.contentId }),
        ...(b.mediaType === 'movie' || b.mediaType === 'tv' ? { mediaType: b.mediaType } : {}),
        ...(typeof b.collectionId === 'string' && {
            collectionId: b.collectionId.slice(0, MAX_ID_LENGTH),
        }),
        ...(typeof b.shareId === 'string' && { shareId: b.shareId.slice(0, MAX_ID_LENGTH) }),
        // Only an address inside the site: the bell navigates to it when clicked.
        ...(typeof b.actionUrl === 'string' &&
            b.actionUrl.startsWith('/') &&
            !b.actionUrl.startsWith('//') &&
            b.actionUrl.length <= MAX_URL_LENGTH && { actionUrl: b.actionUrl }),
        ...(imageUrl !== undefined && { imageUrl }),
        ...(expiresIn !== undefined && { expiresIn }),
    }

    // userId from session - never from body
    const notification = await createNotification(userId, notificationRequest)

    return NextResponse.json({ success: true, notification }, { status: 201 })
})
