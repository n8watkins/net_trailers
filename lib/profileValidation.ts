/**
 * Validation of a profile update (PATCH /api/profiles/[userId]).
 *
 * The body comes from the browser, so each field is type-checked and only the
 * known fields are passed on. A wrong type is a 400 for the caller, never a
 * thrown TypeError further down.
 */

import {
    DEFAULT_PROFILE_VISIBILITY,
    PROFILE_CONSTRAINTS,
    type AvatarSource,
    type ProfileVisibility,
    type UpdateProfileRequest,
} from '@/types/profile'

export const AVATAR_SOURCES: readonly AvatarSource[] = ['google', 'custom', 'generated']

const MAX_GENRE_ID_LENGTH = 50

export type ProfileUpdateResult =
    { ok: true; value: UpdateProfileRequest } | { ok: false; error: string }

const fail = (error: string): { ok: false; error: string } => ({ ok: false, error })

export function validateProfileUpdate(body: unknown): ProfileUpdateResult {
    if (typeof body !== 'object' || body === null || Array.isArray(body)) {
        return fail('Missing request body')
    }
    const b = body as Record<string, unknown>
    const value: UpdateProfileRequest = {}

    if (b.displayName !== undefined) {
        if (typeof b.displayName !== 'string') return fail('Display name must be a string')
        const trimmed = b.displayName.trim()
        if (
            trimmed.length < PROFILE_CONSTRAINTS.MIN_DISPLAY_NAME_LENGTH ||
            trimmed.length > PROFILE_CONSTRAINTS.MAX_DISPLAY_NAME_LENGTH
        ) {
            return fail('Display name length is invalid')
        }
        value.displayName = b.displayName
    }

    if (b.username !== undefined) {
        // null (or an empty string) clears the username.
        if (b.username !== null && typeof b.username !== 'string') {
            return fail('Username must be a string')
        }
        value.username = b.username
    }

    if (b.description !== undefined) {
        if (typeof b.description !== 'string') return fail('Description must be a string')
        if (b.description.length > PROFILE_CONSTRAINTS.MAX_DESCRIPTION_LENGTH) {
            return fail('Description exceeds maximum length')
        }
        value.description = b.description
    }

    if (b.favoriteGenres !== undefined) {
        if (!Array.isArray(b.favoriteGenres)) return fail('favoriteGenres must be an array')
        if (b.favoriteGenres.length > PROFILE_CONSTRAINTS.MAX_FAVORITE_GENRES) {
            return fail('Too many favourite genres')
        }
        if (
            !b.favoriteGenres.every(
                (g): g is string =>
                    typeof g === 'string' && g.length > 0 && g.length <= MAX_GENRE_ID_LENGTH
            )
        ) {
            return fail('favoriteGenres must be a list of genre ids')
        }
        value.favoriteGenres = b.favoriteGenres
    }

    if (b.isPublic !== undefined) {
        if (typeof b.isPublic !== 'boolean') return fail('isPublic must be true or false')
        value.isPublic = b.isPublic
    }

    if (b.avatarSource !== undefined) {
        if (!AVATAR_SOURCES.includes(b.avatarSource as AvatarSource)) {
            return fail('avatarSource must be google, custom or generated')
        }
        value.avatarSource = b.avatarSource as AvatarSource
    }

    if (b.visibility !== undefined) {
        if (
            typeof b.visibility !== 'object' ||
            b.visibility === null ||
            Array.isArray(b.visibility)
        ) {
            return fail('visibility must be an object')
        }
        const visibility: Partial<ProfileVisibility> = {}
        for (const key of Object.keys(DEFAULT_PROFILE_VISIBILITY) as Array<
            keyof ProfileVisibility
        >) {
            const entry = (b.visibility as Record<string, unknown>)[key]
            if (entry === undefined) continue
            if (typeof entry !== 'boolean') return fail(`visibility.${key} must be true or false`)
            visibility[key] = entry
        }
        value.visibility = visibility
    }

    return { ok: true, value }
}
