/**
 * /api/profiles/[userId]
 *
 * GET  - Public profile read. No authentication required.
 *         Respects ProfileVisibility.enablePublicProfile; returns a sanitised
 *         subset of the UserProfile (omits private `email` field).
 *
 * PATCH - Authenticated profile update. Only the session-authenticated user
 *          may update their own profile (or an admin may update any profile).
 *          User id is always taken from the session, never from the URL.
 */

import { NextRequest, NextResponse } from 'next/server'

import { withAuth } from '@/lib/auth-middleware'
import { currentUserId, isCurrentUserAdmin } from '@/db/queries/_helpers'
import {
    checkUsernameAvailability,
    createProfileForAccount,
    getProfile,
    updateProfile,
} from '@/db/queries/profiles'
import { isPublicProfileEnabled, resolveProfileVisibility } from '@/db/queries/profileVisibility'
import { validateProfileUpdate } from '@/lib/profileValidation'

type RouteContext = { params: Promise<{ userId: string }> }

/* -------------------------------------------------------------------------- */
/*  GET - public profile                                                       */
/* -------------------------------------------------------------------------- */

export async function GET(_request: NextRequest, { params }: RouteContext): Promise<NextResponse> {
    const { userId: rawId } = await params
    const userId = rawId?.trim()

    if (!userId) {
        return NextResponse.json({ success: false, error: 'Missing userId' }, { status: 400 })
    }

    try {
        const profile = await getProfile(userId)

        if (!profile) {
            return NextResponse.json(
                { success: false, error: 'Profile not found' },
                { status: 404 }
            )
        }

        // Owner (or admin) sees their own full profile regardless of visibility.
        const requesterId = await currentUserId()
        const isOwner = requesterId === userId

        if (!isOwner) {
            // Respect the public-profile master toggle. When a user has disabled
            // their public profile we treat it as non-existent to anyone else -
            // avoids leaking name/avatar/bio/stats of a profile meant to be private.
            const isPubliclyVisible = isPublicProfileEnabled(
                resolveProfileVisibility(profile.visibility)
            )

            if (!isPubliclyVisible && !(await isCurrentUserAdmin())) {
                return NextResponse.json(
                    { success: false, error: 'Profile not found' },
                    { status: 404 }
                )
            }
        }

        // Strip private fields before returning publicly.

        const { email: _email, ...publicProfile } = profile

        return NextResponse.json({ success: true, profile: publicProfile })
    } catch (error) {
        console.error('[profiles/GET] Error fetching profile:', error)
        return NextResponse.json(
            { success: false, error: 'Failed to fetch profile' },
            { status: 500 }
        )
    }
}

/* -------------------------------------------------------------------------- */
/*  PATCH - authenticated update (own profile or admin)                       */
/* -------------------------------------------------------------------------- */

export const PATCH = withAuth(
    async (request: NextRequest, sessionUserId: string, context?: RouteContext) => {
        const { userId: rawTargetId } = await context!.params
        const targetUserId = rawTargetId?.trim()

        if (!targetUserId) {
            return NextResponse.json({ success: false, error: 'Missing userId' }, { status: 400 })
        }

        // Ownership check - only the owner or an admin may update a profile.
        if (targetUserId !== sessionUserId) {
            const admin = await isCurrentUserAdmin()
            if (!admin) {
                return NextResponse.json(
                    { success: false, error: 'Not authorised to update this profile' },
                    { status: 403 }
                )
            }
        }

        let body: unknown
        try {
            body = await request.json()
        } catch {
            return NextResponse.json(
                { success: false, error: 'Invalid JSON body' },
                { status: 400 }
            )
        }

        const checked = validateProfileUpdate(body)
        if (!checked.ok) {
            return NextResponse.json({ success: false, error: checked.error }, { status: 400 })
        }
        const updates = checked.value

        if (
            updates.username !== undefined &&
            updates.username !== '' &&
            updates.username !== null
        ) {
            // Pre-validate so we return a clear message rather than a DB error.
            const availability = await checkUsernameAvailability(updates.username, targetUserId)
            if (!availability.available) {
                return NextResponse.json(
                    {
                        success: false,
                        error: availability.error ?? 'Username is not available',
                    },
                    { status: 409 }
                )
            }
        }

        try {
            // A new account has no profile row until its owner first saves
            // something here: create it then, or the update below would change
            // nothing and still answer success. Nobody else can create it.
            if (!(await getProfile(targetUserId))) {
                const created =
                    targetUserId === sessionUserId &&
                    (await createProfileForAccount(targetUserId, updates.displayName))
                if (!created) {
                    return NextResponse.json(
                        { success: false, error: 'Profile not found' },
                        { status: 404 }
                    )
                }
            }

            // Always write to the target's row; session userId used only for auth.
            await updateProfile(targetUserId, updates)

            // Return the updated profile so the store can update its local copy.
            const profile = await getProfile(targetUserId)

            const { email: _email, ...publicProfile } = profile ?? {}

            return NextResponse.json({ success: true, profile: publicProfile })
        } catch (error) {
            console.error('[profiles/PATCH] Error updating profile:', error)
            // A UNIQUE constraint violation from the username column surfaces here.
            const message = (error as Error).message ?? ''
            if (message.toLowerCase().includes('unique')) {
                return NextResponse.json(
                    { success: false, error: 'Username is already taken' },
                    { status: 409 }
                )
            }
            return NextResponse.json(
                { success: false, error: 'Failed to update profile' },
                { status: 500 }
            )
        }
    }
)
