import { create } from 'zustand'
import { cacheLog } from '../utils/debugLogger'

export interface CacheStatus {
    cacheHits: number
    cacheMisses: number
}

export interface CacheState {
    cacheStatus: CacheStatus
}

export interface CacheActions {
    recordCacheHit: () => void
    recordCacheMiss: () => void
    clearCache: () => void
}

export type CacheStore = CacheState & CacheActions

export const useCacheStore = create<CacheStore>((set) => ({
    cacheStatus: {
        cacheHits: 0,
        cacheMisses: 0,
    },

    recordCacheHit: () => {
        set((state) => ({
            cacheStatus: {
                ...state.cacheStatus,
                cacheHits: state.cacheStatus.cacheHits + 1,
            },
        }))
        cacheLog('✅ [CacheStore] Cache hit recorded')
    },

    recordCacheMiss: () => {
        set((state) => ({
            cacheStatus: {
                ...state.cacheStatus,
                cacheMisses: state.cacheStatus.cacheMisses + 1,
            },
        }))
        cacheLog('❌ [CacheStore] Cache miss recorded')
    },

    clearCache: () => {
        set({
            cacheStatus: {
                cacheHits: 0,
                cacheMisses: 0,
            },
        })
        cacheLog('🧹 [CacheStore] Cache cleared')
    },
}))
