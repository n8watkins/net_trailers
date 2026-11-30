/**
 * Global type declarations for window extensions
 */

declare global {
    /**
     * Server-side rate limiting for activity tracking
     * Tracks requests per IP to prevent spam
     */
    var activityRateLimits: Map<string, { count: number; windowStart: number }> | undefined
}

// This export is necessary to make this file a module
export {}
