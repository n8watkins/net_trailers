/**
 * POST /api/shares/create
 *
 * Create a shareable link for a collection. Auth.js session is used for
 * identity - no token is required.
 *
 * The link holds a snapshot of the collection's saved titles (card fields
 * only), taken now from the owner's stored data, never from the request.
 *
 * Request body:
 * {
 *   collectionId: string
 *   expiresIn?: 'never' | '7days' | '30days' | '90days'
 *   settings?: { showOwnerName?: boolean }
 *   allowDuplicates?: boolean
 * }
 *
 * Response:
 * {
 *   success: boolean
 *   shareId?: string
 *   shareUrl?: string
 *   share?: ShareableLink
 *   error?: string
 * }
 * 400 for a malformed body or a collection with no saved titles, 404 for a
 * collection the user does not have, 409 for the share limits.
 */

import { NextRequest, NextResponse } from 'next/server'

import { withAuth } from '@/lib/auth-middleware'
import { consumeLimits, tooManyRequests } from '@/lib/durableLimit'
import { createShare, ShareRequestError } from '@/db/queries/shares'
import { loadUserPreferences } from '@/db/queries/userPreferences'
import { apiError } from '@/utils/debugLogger'
import { SHARE_EXPIRATION_DURATIONS } from '@/types/sharing'
import type { CreateShareRequest, ShareExpirationOption } from '@/types/sharing'
import type { UserList } from '@/types/collections'

function badRequest(error: string) {
    return NextResponse.json({ success: false, error }, { status: 400 })
}

/** The body as a CreateShareRequest, or an error message. */
function parseBody(body: unknown): CreateShareRequest | string {
    if (!body || typeof body !== 'object') return 'Invalid request body'
    const { collectionId, expiresIn, settings, allowDuplicates } = body as Record<string, unknown>
    if (typeof collectionId !== 'string' || collectionId.length === 0 || collectionId.length > 100)
        return 'Collection ID is required'
    if (
        expiresIn !== undefined &&
        !(typeof expiresIn === 'string' && Object.hasOwn(SHARE_EXPIRATION_DURATIONS, expiresIn))
    )
        return 'expiresIn must be never, 7days, 30days or 90days'
    if (allowDuplicates !== undefined && typeof allowDuplicates !== 'boolean')
        return 'allowDuplicates must be a boolean'
    let showOwnerName: boolean | undefined
    if (settings !== undefined) {
        if (!settings || typeof settings !== 'object') return 'settings must be an object'
        const value = (settings as Record<string, unknown>).showOwnerName
        if (value !== undefined && typeof value !== 'boolean')
            return 'settings.showOwnerName must be a boolean'
        showOwnerName = value as boolean | undefined
    }
    return {
        collectionId,
        expiresIn: expiresIn as ShareExpirationOption | undefined,
        settings: showOwnerName === undefined ? undefined : { showOwnerName },
        allowDuplicates: allowDuplicates as boolean | undefined,
    }
}

async function handleCreateShare(request: NextRequest, userId: string): Promise<NextResponse> {
    // Apply strict rate limiting for share creation.
    const limited = await consumeLimits([
        { key: `share-create:user:${userId}`, limit: 10, window: { ms: 60_000 } },
    ])
    if (!limited.allowed) {
        return tooManyRequests(limited)
    }

    try {
        let raw: unknown
        try {
            raw = await request.json()
        } catch {
            return badRequest('Invalid JSON body')
        }
        const body = parseBody(raw)
        if (typeof body === 'string') return badRequest(body)

        // Load the user's preferences so we can find the collection and build
        // the snapshot. This is the only cross-domain read - the collection
        // lives inside userPreferences.userCreatedWatchlists.
        const preferences = await loadUserPreferences(userId)
        const collections: UserList[] = preferences.userCreatedWatchlists ?? []
        const collection = collections.find((c) => c.id === body.collectionId)

        if (!collection) {
            return NextResponse.json(
                { success: false, error: 'Collection not found' },
                { status: 404 }
            )
        }

        const response = await createShare(userId, body.collectionId, collection, body)

        return NextResponse.json({ success: true, ...response })
    } catch (error) {
        if (error instanceof ShareRequestError) {
            return NextResponse.json(
                { success: false, error: error.message },
                { status: error.status }
            )
        }
        apiError('Error creating share link:', error)
        return NextResponse.json(
            { success: false, error: 'Failed to create share link' },
            { status: 500 }
        )
    }
}

export const POST = withAuth(handleCreateShare)
