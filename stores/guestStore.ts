import { createUserStore, UserState, UserActions } from './createUserStore'
import { LocalStorageAdapter } from '../services/localStorageAdapter'
import { guestError } from '../utils/debugLogger'

// Export types for backward compatibility
export interface GuestState extends Omit<UserState, 'syncStatus' | 'userId'> {
    guestId?: string
}

export interface GuestActions extends Omit<UserActions, 'syncWithStorage'> {
    syncFromLocalStorage: (guestId: string) => Promise<void>
    clearAllData: () => void
}

export type GuestStore = GuestState & GuestActions

// Create the guest store using the factory with LocalStorage adapter
const adapter = new LocalStorageAdapter()

// Export the raw store from the factory - it's already a properly typed Zustand store
export const useGuestStore = createUserStore({
    adapter,
    logger: {
        error: guestError,
        // The guest logger has no warnings: they were never shown
        warn: () => undefined,
    },
    idField: 'guestId',
    trackingContext: 'GuestStore',
    enableServerSync: false,
    enableGuestFeatures: true,
})
