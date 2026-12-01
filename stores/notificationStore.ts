/**
 * Notification Store (Zustand)
 *
 * Manages notification state with polling sync with the server
 */

import { create } from 'zustand'
import { devtools } from 'zustand/middleware'
import { Notification, NotificationStats } from '../types/notifications'
import {
    getAllNotifications,
    getUnreadNotifications,
    markAsRead,
    markAllAsRead,
    deleteNotification,
    deleteAllNotifications,
    getNotificationStats,
    subscribeToNotifications,
} from '../utils/notifications'

const GUEST_ID_PREFIX = 'guest_'

const isGuestUserId = (userId?: string | null): boolean =>
    Boolean(userId && userId.startsWith(GUEST_ID_PREFIX))

// Guest sessions use local notifications only, so they never reach the server
function ensureAuthUser(userId: string | null | undefined): userId is string {
    return Boolean(userId) && !isGuestUserId(userId)
}

interface NotificationState {
    // State
    notifications: Notification[]
    unreadCount: number
    isLoading: boolean
    isPanelOpen: boolean
    stats: NotificationStats | null
    error: string | null

    // Real-time subscription
    unsubscribe: (() => void) | null

    // Actions
    loadNotifications: (userId: string | null) => Promise<void>
    loadUnreadNotifications: (userId: string | null) => Promise<void>
    loadStats: (userId: string | null) => Promise<void>
    markNotificationAsRead: (userId: string | null, notificationId: string) => Promise<void>
    markAllNotificationsAsRead: (userId: string | null) => Promise<void>
    deleteNotification: (userId: string | null, notificationId: string) => Promise<void>
    deleteAllNotifications: (userId: string | null) => Promise<void>
    togglePanel: () => void
    openPanel: () => void
    closePanel: () => void

    // Real-time subscription
    subscribe: (userId: string | null) => void
    unsubscribeFromNotifications: () => void

    // Utility
    clearNotifications: () => void
    setError: (error: string | null) => void
}

export const useNotificationStore = create<NotificationState>()(
    devtools(
        (set, get) => ({
            // Initial state
            notifications: [],
            unreadCount: 0,
            isLoading: false,
            isPanelOpen: false,
            stats: null,
            error: null,
            unsubscribe: null,

            // Load all notifications
            loadNotifications: async (userId: string | null) => {
                if (!ensureAuthUser(userId)) {
                    set({
                        notifications: [],
                        unreadCount: 0,
                        isLoading: false,
                        error: null,
                    })
                    return
                }

                set({ isLoading: true, error: null })

                try {
                    const result = await getAllNotifications(userId)
                    const rawNotifications = result.data

                    // Deduplicate notifications by ID to prevent React key warnings
                    const seen = new Set<string>()
                    const notifications = rawNotifications.filter((notification) => {
                        if (seen.has(notification.id)) {
                            return false
                        }
                        seen.add(notification.id)
                        return true
                    })

                    const unreadCount = notifications.filter((n) => !n.isRead).length

                    set({
                        notifications,
                        unreadCount,
                        isLoading: false,
                    })
                } catch (error) {
                    console.error('Error loading notifications:', error)
                    set({
                        error:
                            error instanceof Error ? error.message : 'Failed to load notifications',
                        isLoading: false,
                    })
                }
            },

            // Load only unread notifications
            loadUnreadNotifications: async (userId: string | null) => {
                if (!ensureAuthUser(userId)) {
                    set({
                        notifications: [],
                        unreadCount: 0,
                        isLoading: false,
                        error: null,
                    })
                    return
                }

                set({ isLoading: true, error: null })

                try {
                    const result = await getUnreadNotifications(userId)
                    const unreadNotifications = result.data
                    const unreadCount = unreadNotifications.length

                    set({
                        notifications: unreadNotifications,
                        unreadCount,
                        isLoading: false,
                    })
                } catch (error) {
                    console.error('Error loading unread notifications:', error)
                    set({
                        error:
                            error instanceof Error
                                ? error.message
                                : 'Failed to load unread notifications',
                        isLoading: false,
                    })
                }
            },

            // Load notification statistics
            loadStats: async (userId: string | null) => {
                if (!ensureAuthUser(userId)) {
                    set({ stats: null })
                    return
                }

                try {
                    const stats = await getNotificationStats(userId)
                    set({ stats })
                } catch (error) {
                    console.error('Error loading notification stats:', error)
                }
            },

            // Mark a notification as read
            markNotificationAsRead: async (userId: string | null, notificationId: string) => {
                if (!ensureAuthUser(userId)) {
                    return
                }

                try {
                    await markAsRead(userId, notificationId)

                    // Update local state
                    set((state) => ({
                        notifications: state.notifications.map((n) =>
                            n.id === notificationId ? { ...n, isRead: true } : n
                        ),
                        unreadCount: Math.max(0, state.unreadCount - 1),
                    }))
                } catch (error) {
                    console.error('Error marking notification as read:', error)
                    set({
                        error:
                            error instanceof Error
                                ? error.message
                                : 'Failed to mark notification as read',
                    })
                }
            },

            // Mark all notifications as read
            markAllNotificationsAsRead: async (userId: string | null) => {
                if (!ensureAuthUser(userId)) {
                    return
                }

                set({ isLoading: true, error: null })

                try {
                    await markAllAsRead(userId)

                    // Update local state
                    set((state) => ({
                        notifications: state.notifications.map((n) => ({ ...n, isRead: true })),
                        unreadCount: 0,
                        isLoading: false,
                    }))
                } catch (error) {
                    console.error('Error marking all as read:', error)
                    set({
                        error:
                            error instanceof Error
                                ? error.message
                                : 'Failed to mark all notifications as read',
                        isLoading: false,
                    })
                }
            },

            // Delete a notification
            deleteNotification: async (userId: string | null, notificationId: string) => {
                if (!ensureAuthUser(userId)) {
                    return
                }

                try {
                    await deleteNotification(userId, notificationId)

                    // Update local state
                    set((state) => {
                        const notification = state.notifications.find(
                            (n) => n.id === notificationId
                        )
                        const wasUnread = notification && !notification.isRead

                        return {
                            notifications: state.notifications.filter(
                                (n) => n.id !== notificationId
                            ),
                            unreadCount: wasUnread
                                ? Math.max(0, state.unreadCount - 1)
                                : state.unreadCount,
                        }
                    })
                } catch (error) {
                    console.error('Error deleting notification:', error)
                    set({
                        error:
                            error instanceof Error
                                ? error.message
                                : 'Failed to delete notification',
                    })
                }
            },

            // Delete all notifications
            deleteAllNotifications: async (userId: string | null) => {
                if (!ensureAuthUser(userId)) {
                    return
                }

                set({ isLoading: true, error: null })

                try {
                    // Temporarily unsubscribe to prevent race conditions during deletion
                    const currentUnsubscribe = get().unsubscribe
                    if (currentUnsubscribe) {
                        currentUnsubscribe()
                        set({ unsubscribe: null })
                    }

                    // Clear local state immediately for instant UI feedback
                    set({
                        notifications: [],
                        unreadCount: 0,
                    })

                    // Delete from the server
                    await deleteAllNotifications(userId)

                    // Re-subscribe after deletion completes
                    const unsubscribe = subscribeToNotifications(userId, (notifications) => {
                        // Deduplicate notifications by ID to prevent React key warnings
                        const seen = new Set<string>()
                        const uniqueNotifications = notifications.filter((notification) => {
                            if (seen.has(notification.id)) {
                                return false
                            }
                            seen.add(notification.id)
                            return true
                        })

                        const unreadCount = uniqueNotifications.filter((n) => !n.isRead).length

                        set({
                            notifications: uniqueNotifications,
                            unreadCount,
                            isLoading: false,
                        })
                    })

                    set({ unsubscribe, isLoading: false })
                } catch (error) {
                    console.error('Error deleting all notifications:', error)
                    set({
                        error:
                            error instanceof Error
                                ? error.message
                                : 'Failed to delete all notifications',
                        isLoading: false,
                    })

                    // Re-subscribe even on error to restore real-time updates
                    const unsubscribe = subscribeToNotifications(userId, (notifications) => {
                        // Deduplicate notifications by ID to prevent React key warnings
                        const seen = new Set<string>()
                        const uniqueNotifications = notifications.filter((notification) => {
                            if (seen.has(notification.id)) {
                                return false
                            }
                            seen.add(notification.id)
                            return true
                        })

                        const unreadCount = uniqueNotifications.filter((n) => !n.isRead).length

                        set({
                            notifications: uniqueNotifications,
                            unreadCount,
                            isLoading: false,
                        })
                    })

                    set({ unsubscribe })
                }
            },

            // Toggle notification panel
            togglePanel: () => {
                set((state) => ({ isPanelOpen: !state.isPanelOpen }))
            },

            // Open notification panel
            openPanel: () => {
                set({ isPanelOpen: true })
            },

            // Close notification panel
            closePanel: () => {
                set({ isPanelOpen: false })
            },

            // Subscribe to real-time updates
            subscribe: (userId: string | null) => {
                if (!ensureAuthUser(userId)) {
                    return
                }

                // Unsubscribe from previous subscription if exists
                const currentUnsubscribe = get().unsubscribe
                if (currentUnsubscribe) {
                    currentUnsubscribe()
                }

                // Create new subscription
                const unsubscribe = subscribeToNotifications(userId, (notifications) => {
                    // Deduplicate notifications by ID to prevent React key warnings
                    const seen = new Set<string>()
                    const uniqueNotifications = notifications.filter((notification) => {
                        if (seen.has(notification.id)) {
                            return false
                        }
                        seen.add(notification.id)
                        return true
                    })

                    const unreadCount = uniqueNotifications.filter((n) => !n.isRead).length

                    set({
                        notifications: uniqueNotifications,
                        unreadCount,
                        isLoading: false,
                    })
                })

                set({ unsubscribe })
            },

            // Unsubscribe from real-time updates
            unsubscribeFromNotifications: () => {
                const unsubscribe = get().unsubscribe
                if (unsubscribe) {
                    unsubscribe()
                    set({ unsubscribe: null })
                }
            },

            // Clear all notifications (local state only)
            clearNotifications: () => {
                // Unsubscribe first
                const unsubscribe = get().unsubscribe
                if (unsubscribe) {
                    unsubscribe()
                }

                set({
                    notifications: [],
                    unreadCount: 0,
                    isLoading: false,
                    isPanelOpen: false,
                    stats: null,
                    error: null,
                    unsubscribe: null,
                })
            },

            // Set error message
            setError: (error: string | null) => {
                set({ error })
            },
        }),
        { name: 'NotificationStore' }
    )
)
