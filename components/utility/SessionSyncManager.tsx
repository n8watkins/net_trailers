import { useEffect } from 'react'
import { useSessionStore } from '../../stores/sessionStore'
import { useAuthStore } from '../../stores/authStore'
import { useGuestStore } from '../../stores/guestStore'
import { useWatchHistoryStore } from '../../stores/watchHistoryStore'
import useAuth from '../../hooks/useAuth'
import { getCachedUserId } from '../../utils/authCache'
import { authError } from '../../utils/debugLogger'

/**
 * Centralized session sync manager - ensures server sync happens only ONCE
 * This component should be mounted once at the app root level
 */
export function SessionSyncManager() {
    const { user, loading: authLoading } = useAuth()
    const {
        sessionType,
        activeSessionId,
        isInitialized,
        initializeGuestSession,
        initializeAuthSession,
        switchToGuest,
        switchToAuth,
    } = useSessionStore()

    const authStore = useAuthStore()
    const guestStore = useGuestStore()
    const watchHistoryStore = useWatchHistoryStore()

    // CRITICAL: Check cache directly (synchronous) to avoid guest mode flicker
    // This runs immediately on mount, before any async state updates
    // ONLY initialize auth optimistically if we have a cached user ID
    // DO NOT initialize guest mode until the session check confirms no user
    useEffect(() => {
        if (!isInitialized && authLoading) {
            // Check cache DIRECTLY (not through state which updates async)
            const cachedUserId = getCachedUserId()
            if (cachedUserId) {
                initializeAuthSession(cachedUserId)
            }
            // With no cached user, DO NOT initialize guest session here - wait for the session check
        }
    }, [isInitialized, authLoading, initializeAuthSession])

    // Initialize session based on the Auth.js session result
    useEffect(() => {
        // If still loading, wait (an optimistic init above may already have happened)
        if (authLoading) return

        // CRITICAL: Auth check complete (authLoading = false)
        // Now we can safely initialize guest mode if no user found
        if (!isInitialized) {
            if (user) {
                initializeAuthSession(user.uid)
            } else {
                initializeGuestSession()
            }
        }
    }, [authLoading, isInitialized, user, initializeAuthSession, initializeGuestSession])

    // Handle auth state changes
    useEffect(() => {
        if (!isInitialized) return

        const shouldBeAuth = !!user
        const currentlyAuth = sessionType === 'authenticated'

        // CRITICAL: Don't switch away from optimistic auth session if the session check is still confirming
        // This prevents flickering when we've optimistically initialized auth but the session check hasn't responded yet
        if (currentlyAuth && !shouldBeAuth && authLoading) return

        if (currentlyAuth !== shouldBeAuth) {
            if (shouldBeAuth && user) {
                // Clear auth store first if switching users
                if (activeSessionId !== user.uid) {
                    authStore.clearLocalCache()
                }
                switchToAuth(user.uid)
            } else {
                // Only switch to guest if auth is fully loaded (not in progress)
                if (!authLoading) {
                    authStore.clearLocalCache()
                    switchToGuest()
                }
            }
        }
    }, [
        isInitialized,
        sessionType,
        user,
        activeSessionId,
        authLoading,
        switchToAuth,
        switchToGuest,
        authStore,
    ])

    // Sync data when session changes
    useEffect(() => {
        if (!isInitialized) return

        // CRITICAL: Don't sync anything while auth is still loading
        // This prevents guest data from loading before we confirm no user
        if (authLoading) return

        if (sessionType === 'authenticated' && user) {
            // Check if we need to sync with the server (mirrors guest sync logic)
            const needsSync =
                !authStore.userId || // Not initialized yet (initial page load)
                authStore.userId !== user.uid // User changed (switched accounts)

            if (needsSync) {
                authStore.syncWithServer!(user.uid)

                // Also load watch history from the server
                watchHistoryStore.loadFromServer(user.uid).catch((error) => {
                    authError('[SessionSyncManager] Failed to load watch history:', error)
                })
            } else if (watchHistoryStore.currentSessionId !== user.uid) {
                // Auth is synced but watch history is not loaded yet
                watchHistoryStore.loadFromServer(user.uid).catch((error) => {
                    authError('[SessionSyncManager] Failed to load watch history:', error)
                })
            }
        } else if (sessionType === 'guest') {
            // FIXED: Sync guest data from localStorage using the correct guestId
            // Check if we need to load/sync data (either no data or wrong session)
            const needsSync = !guestStore.guestId || guestStore.guestId !== activeSessionId

            if (needsSync) {
                guestStore.syncFromLocalStorage!(activeSessionId).catch((error) => {
                    authError('[SessionSyncManager] Failed to sync guest data:', error)
                })

                // Also load guest watch history from localStorage
                watchHistoryStore.loadGuestSession(activeSessionId)
            } else if (watchHistoryStore.currentSessionId !== activeSessionId) {
                // Guest data is synced but watch history is not loaded yet
                watchHistoryStore.loadGuestSession(activeSessionId)
            }
        }
    }, [isInitialized, sessionType, activeSessionId, user, authLoading])

    // This component doesn't render anything
    return null
}
