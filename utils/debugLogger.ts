/**
 * Logging utilities
 * `devLog` prints in development. The `*Error` and `*Warn` helpers print always.
 * The API helpers print only on the server, in development, with DEBUG_API=true.
 */

/**
 * General-Purpose Dev Logging
 * Only logs in development mode - production logs are stripped by Next.js
 */
export function devLog(...args: unknown[]): void {
    if (process.env.NODE_ENV !== 'production') {
        console.log(...args)
    }
}

/**
 * Auth Logging (sign-in flow, session initialization)
 */
export function authError(...args: unknown[]): void {
    console.error('[Auth Error]', ...args)
}

export function authWarn(...args: unknown[]): void {
    console.warn('[Auth Warning]', ...args)
}

/**
 * Session Logging (session management, switching, sync)
 */
export function sessionError(...args: unknown[]): void {
    console.error('[Session Error]', ...args)
}

/**
 * Guest Logging (guest storage, guest store operations)
 */
export function guestError(...args: unknown[]): void {
    console.error('[Guest Error]', ...args)
}

/**
 * API & Server-side Logging (API routes, server errors, TMDB calls)
 * Useful for debugging API routes, server-side operations, and external API calls
 *
 * Server-side only: set DEBUG_API=true in .env.local
 */
function isApiDebugEnabled(): boolean {
    return typeof window === 'undefined' && process.env.DEBUG_API === 'true'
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
export function watchHistoryError(...args: unknown[]): void {
    console.error('[Watch History Error]', ...args)
}
