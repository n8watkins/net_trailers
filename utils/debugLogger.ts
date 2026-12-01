/**
 * Logging utilities that respect debug settings
 * The per-area logs (auth, session, cache and so on) print only in development, and only after
 * the matching flag is set to true in the `debugSettings` localStorage entry (there is no panel for it)
 */

// Get debug settings from localStorage
function getDebugSettings() {
    if (typeof window === 'undefined') return null

    try {
        const settings = localStorage.getItem('debugSettings')
        if (!settings) return null
        return JSON.parse(settings)
    } catch {
        return null
    }
}

// Check if a specific debug setting is enabled
function isDebugEnabled(setting: string): boolean {
    const settings = getDebugSettings()
    return settings?.[setting] === true
}

/**
 * General-Purpose Dev Logging
 * Only logs in development mode - production logs are stripped by Next.js
 */
export function devLog(...args: unknown[]): void {
    if (process.env.NODE_ENV !== 'production') {
        console.log(...args)
    }
}

export function devWarn(...args: unknown[]): void {
    if (process.env.NODE_ENV !== 'production') {
        console.warn(...args)
    }
}

export function devError(...args: unknown[]): void {
    // Always log errors, even in production
    console.error(...args)
}

/**
 * Auth Logging (sign-in flow, session initialization)
 */
export function authLog(...args: unknown[]): void {
    if (process.env.NODE_ENV !== 'production' && isDebugEnabled('showAuthDebug')) {
        console.log(...args)
    }
}

export function authError(...args: unknown[]): void {
    console.error('[Auth Error]', ...args)
}

export function authWarn(...args: unknown[]): void {
    console.warn('[Auth Warning]', ...args)
}

/**
 * Session Logging (session management, switching, sync)
 */
export function sessionLog(...args: unknown[]): void {
    if (process.env.NODE_ENV !== 'production' && isDebugEnabled('showSessionDebug')) {
        console.log(...args)
    }
}

export function sessionError(...args: unknown[]): void {
    console.error('[Session Error]', ...args)
}

/**
 * Guest Logging (guest storage, guest store operations)
 */
export function guestLog(...args: unknown[]): void {
    if (process.env.NODE_ENV !== 'production' && isDebugEnabled('showGuestDebug')) {
        console.log(...args)
    }
}

export function guestError(...args: unknown[]): void {
    console.error('[Guest Error]', ...args)
}

/**
 * Cache Logging (cache store operations, sessionStorage)
 */
export function cacheLog(...args: unknown[]): void {
    if (process.env.NODE_ENV !== 'production' && isDebugEnabled('showCacheDebug')) {
        console.log(...args)
    }
}

export function cacheError(...args: unknown[]): void {
    console.error('[Cache Error]', ...args)
}

/**
 * UI Interaction Logging (infinite scroll, modals, dropdowns, etc.)
 * Useful for debugging user interactions and UI behavior
 */
export function uiLog(...args: unknown[]): void {
    if (process.env.NODE_ENV !== 'production' && isDebugEnabled('showUIDebug')) {
        console.log(...args)
    }
}

export function uiWarn(...args: unknown[]): void {
    if (process.env.NODE_ENV !== 'production' && isDebugEnabled('showUIDebug')) {
        console.warn(...args)
    }
}

/**
 * Tracking Logging (interaction tracking, analytics, recommendations)
 */
export function trackingLog(...args: unknown[]): void {
    if (process.env.NODE_ENV !== 'production' && isDebugEnabled('showTrackingDebug')) {
        console.log(...args)
    }
}

/**
 * Notification Logging (notifications, toasts)
 */
export function notificationLog(...args: unknown[]): void {
    if (process.env.NODE_ENV !== 'production' && isDebugEnabled('showNotificationDebug')) {
        console.log(...args)
    }
}

export function notificationWarn(...args: unknown[]): void {
    if (process.env.NODE_ENV !== 'production' && isDebugEnabled('showNotificationDebug')) {
        console.warn(...args)
    }
}

/**
 * API & Server-side Logging (API routes, server errors, TMDB calls)
 * Useful for debugging API routes, server-side operations, and external API calls
 *
 * Server-side: Uses DEBUG_API env var (set DEBUG_API=true in .env.local)
 * Client-side: Uses localStorage debug settings
 */
function isApiDebugEnabled(): boolean {
    // Server-side: check environment variable
    if (typeof window === 'undefined') {
        return process.env.DEBUG_API === 'true'
    }
    // Client-side: check localStorage settings
    return isDebugEnabled('showApiDebug')
}

export function apiLog(...args: unknown[]): void {
    if (process.env.NODE_ENV !== 'production' && isApiDebugEnabled()) {
        console.log('[API]', ...args)
    }
}

export function apiWarn(...args: unknown[]): void {
    if (process.env.NODE_ENV !== 'production' && isApiDebugEnabled()) {
        console.warn('[API]', ...args)
    }
}

export function apiError(...args: unknown[]): void {
    if (process.env.NODE_ENV !== 'production' && isApiDebugEnabled()) {
        console.error('[API]', ...args)
    }
}

/**
 * Watch History Logging (watch history tracking, sync)
 */
export function watchHistoryLog(...args: unknown[]): void {
    if (process.env.NODE_ENV !== 'production' && isDebugEnabled('showWatchHistoryDebug')) {
        console.log(...args)
    }
}

export function watchHistoryWarn(...args: unknown[]): void {
    if (process.env.NODE_ENV !== 'production' && isDebugEnabled('showWatchHistoryDebug')) {
        console.warn(...args)
    }
}

export function watchHistoryError(...args: unknown[]): void {
    console.error('[Watch History Error]', ...args)
}

/**
 * Banner Logging (banner carousel, image loading)
 */
export function bannerLog(...args: unknown[]): void {
    if (process.env.NODE_ENV !== 'production' && isDebugEnabled('showBannerDebug')) {
        console.log(...args)
    }
}
