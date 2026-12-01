import { createUserStore, UserState, UserActions } from './createUserStore'
import { ApiStorageAdapter } from '../services/apiStorageAdapter'
import { authError, authWarn } from '../utils/debugLogger'

// Export types for backward compatibility
export interface AuthState extends Omit<UserState, 'guestId'> {
    userId?: string
    syncStatus: 'synced' | 'syncing' | 'offline'
}

export interface AuthActions extends Omit<
    UserActions,
    'syncWithStorage' | 'syncFromLocalStorage' | 'clearAllData'
> {
    syncWithServer: (userId: string) => Promise<void>
}

export type AuthStore = AuthState & AuthActions

// Create the auth store using the factory with the Turso API adapter
const adapter = new ApiStorageAdapter()

// Export the raw store from the factory - it's already a properly typed Zustand store
export const useAuthStore = createUserStore({
    adapter,
    logger: {
        error: authError,
        warn: authWarn,
    },
    idField: 'userId',
    trackingContext: 'AuthStore',
    enableServerSync: true,
    enableGuestFeatures: false,
})
