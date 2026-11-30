/**
 * Secure authentication cache for optimistic auth state loading
 *
 * This provides a fast, synchronous check for auth state based on:
 * 1. Previous successful auth (cached in memory + localStorage)
 * 2. The Auth.js session cookie (validated server-side)
 *
 * Security notes:
 * - This is only used for UI optimization (showing loading vs initial state)
 * - Auth.js still performs full validation on every page load
 * - We never skip the session check, just optimize the UX while it happens
 * - Cache is cleared on explicit logout
 * - Cache expires after 7 days of inactivity
 */

import { authLog, authError } from './debugLogger'

const AUTH_CACHE_KEY = 'nettrailer_auth_cache'
const CACHE_EXPIRY_DAYS = 7

interface AuthCache {
    wasAuthenticated: boolean
    lastAuthTime: number
    userId?: string
    email?: string
    displayName?: string
    photoURL?: string
}

/**
 * Check if user was previously authenticated (optimistic check)
 * This is synchronous and fast for immediate UI decisions
 */
export function wasRecentlyAuthenticated(): boolean {
    if (typeof window === 'undefined') return false

    try {
        const cached = localStorage.getItem(AUTH_CACHE_KEY)
        if (!cached) return false

        const data: AuthCache = JSON.parse(cached)

        // Check if cache is expired (7 days)
        const expiryMs = CACHE_EXPIRY_DAYS * 24 * 60 * 60 * 1000
        const isExpired = Date.now() - data.lastAuthTime > expiryMs

        if (isExpired) {
            // Clean up expired cache
            clearAuthCache()
            return false
        }

        return data.wasAuthenticated
    } catch (error) {
        authError('[AuthCache] Error reading cache:', error)
        return false
    }
}

/**
 * Get cached user ID if available (for session initialization optimization)
 */
export function getCachedUserId(): string | null {
    if (typeof window === 'undefined') return null

    try {
        const cached = localStorage.getItem(AUTH_CACHE_KEY)
        if (!cached) return null

        const data: AuthCache = JSON.parse(cached)

        // Check if cache is expired
        const expiryMs = CACHE_EXPIRY_DAYS * 24 * 60 * 60 * 1000
        const isExpired = Date.now() - data.lastAuthTime > expiryMs

        if (isExpired) {
            return null
        }

        return data.userId || null
    } catch (error) {
        authError('[AuthCache] Error reading cached user ID:', error)
        return null
    }
}

/**
 * Get complete cached user data for optimistic UI rendering
 */
export function getCachedUserData(): AuthCache | null {
    if (typeof window === 'undefined') return null

    try {
        const cached = localStorage.getItem(AUTH_CACHE_KEY)
        if (!cached) return null

        const data: AuthCache = JSON.parse(cached)

        // Check if cache is expired
        const expiryMs = CACHE_EXPIRY_DAYS * 24 * 60 * 60 * 1000
        const isExpired = Date.now() - data.lastAuthTime > expiryMs

        if (isExpired) {
            return null
        }

        return data
    } catch (error) {
        authError('[AuthCache] Error reading cached user data:', error)
        return null
    }
}

/**
 * Cache successful authentication
 * Called when the session check confirms user is authenticated
 */
export function cacheAuthState(
    userId: string,
    userData?: { email?: string; displayName?: string; photoURL?: string }
): void {
    if (typeof window === 'undefined') return

    try {
        const cache: AuthCache = {
            wasAuthenticated: true,
            lastAuthTime: Date.now(),
            userId,
            email: userData?.email,
            displayName: userData?.displayName,
            photoURL: userData?.photoURL,
        }
        localStorage.setItem(AUTH_CACHE_KEY, JSON.stringify(cache))
        authLog('[AuthCache] Cached auth state for user:', userId)
    } catch (error) {
        authError('[AuthCache] Error caching auth state:', error)
    }
}

/**
 * Clear auth cache (on logout or auth error)
 */
export function clearAuthCache(): void {
    if (typeof window === 'undefined') return

    try {
        localStorage.removeItem(AUTH_CACHE_KEY)
        authLog('[AuthCache] Cleared auth cache')
    } catch (error) {
        authError('[AuthCache] Error clearing cache:', error)
    }
}

/**
 * Update cache timestamp (called on app activity to extend expiry)
 */
export function touchAuthCache(): void {
    if (typeof window === 'undefined') return

    try {
        const cached = localStorage.getItem(AUTH_CACHE_KEY)
        if (!cached) return

        const data: AuthCache = JSON.parse(cached)
        data.lastAuthTime = Date.now()
        localStorage.setItem(AUTH_CACHE_KEY, JSON.stringify(data))
    } catch (error) {
        authError('[AuthCache] Error updating cache timestamp:', error)
    }
}
