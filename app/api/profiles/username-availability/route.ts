/**
 * /api/profiles/username-availability
 *
 * GET ?username=<slug>
 *
 * Returns { available, error? }, limited to 30 checks a minute per caller.
 * The user comes from the session (a `currentUserId` query parameter is
 * ignored), so a signed-in user checking their own username gets
 * `available: true` rather than "already taken".
 */

import { NextRequest, NextResponse } from 'next/server'

import { currentUserId as sessionUserId } from '@/db/queries/_helpers'
import { checkUsernameAvailability } from '@/db/queries/profiles'
import { rateLimitRequest } from '@/lib/requestIdentity'

export async function GET(request: NextRequest): Promise<NextResponse> {
    // Limited per caller so the endpoint cannot be used to list taken usernames.
    const limited = await rateLimitRequest(request, 'username-availability', 30, 60_000)
    if (limited) return limited

    const { searchParams } = request.nextUrl

    const username = searchParams.get('username')?.trim()
    if (!username) {
        return NextResponse.json(
            { available: false, error: 'username query parameter is required' },
            { status: 400 }
        )
    }

    // The caller's own id comes from the session, so their current username
    // still counts as "available" to them and a client cannot ask as someone else.
    const currentUserId = (await sessionUserId()) ?? undefined

    try {
        const result = await checkUsernameAvailability(username, currentUserId)
        return NextResponse.json(result)
    } catch (error) {
        console.error('[username-availability] Error:', error)
        return NextResponse.json(
            { available: false, error: 'Could not verify username availability' },
            { status: 500 }
        )
    }
}
