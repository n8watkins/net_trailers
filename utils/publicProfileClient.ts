import type { PublicProfilePayload } from '@/lib/publicProfile'

export interface LoadedPublicProfile {
    payload: PublicProfilePayload
    /** The account's id, for follow-up calls that only accept an id (never a username). */
    userId: string
}

/**
 * Loads a public profile for the `[userId]` segment of a `/users/...` address, which may hold
 * either a username (`/users/picks`) or an account id. Tries the username first, then the id,
 * the same way the main profile page does, so its sub pages work for both kinds of address.
 *
 * Throws with the API's message when neither lookup finds a profile.
 */
export async function loadPublicProfile(
    identifier: string,
    fallbackMessage = 'Failed to load profile'
): Promise<LoadedPublicProfile> {
    const encoded = encodeURIComponent(identifier)
    let response = await fetch(`/api/public-profile/username/${encoded}`)
    if (response.status === 404) {
        response = await fetch(`/api/public-profile/${encoded}`)
    }
    if (!response.ok) {
        const body = await response.json().catch(() => null)
        throw new Error(body?.error || fallbackMessage)
    }

    const payload = (await response.json()) as PublicProfilePayload
    const profile = payload.profile as PublicProfilePayload['profile'] & { userId?: string }
    return { payload, userId: profile.userId || identifier }
}
