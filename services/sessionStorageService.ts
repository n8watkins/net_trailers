import { sessionError } from '../utils/debugLogger'

/**
 * Session-isolated storage service that ensures complete data separation
 * between guest and authenticated sessions.
 */
export class SessionStorageService {
    private static activeSessionId: string | null = null
    private static sessionType: 'guest' | 'auth' | null = null

    // CRITICAL: Auto-restore session state on class initialization
    static {
        if (typeof window !== 'undefined') {
            try {
                const storedSession = localStorage.getItem('nettrailer_active_session')
                if (storedSession) {
                    const session = JSON.parse(storedSession)
                    this.activeSessionId = session.sessionId
                    this.sessionType = session.type
                }
            } catch (error) {
                sessionError(`❌ [SessionStorage] Failed to restore session state:`, error)
            }
        }
    }

    // Initialize a session with complete isolation
    static initializeSession(sessionId: string, type: 'guest' | 'auth'): void {
        this.activeSessionId = sessionId
        this.sessionType = type

        // CRITICAL: Persist session state for page reload survival
        if (typeof window !== 'undefined') {
            try {
                localStorage.setItem(
                    'nettrailer_active_session',
                    JSON.stringify({
                        sessionId,
                        type,
                        timestamp: new Date().toISOString(),
                    })
                )
            } catch (error) {
                sessionError(`❌ [SessionStorage] Failed to persist session state:`, error)
            }
        }
    }

    // Get the current session prefix for storage keys
    private static getSessionPrefix(): string {
        if (!this.activeSessionId || !this.sessionType) {
            throw new Error('No active session initialized')
        }
        return `nettrailer_${this.sessionType}_${this.activeSessionId}`
    }

    // Store data with session isolation
    static setSessionData(key: string, data: unknown): void {
        if (typeof window === 'undefined') return

        const sessionKey = `${this.getSessionPrefix()}_${key}`
        try {
            localStorage.setItem(sessionKey, JSON.stringify(data))
        } catch (error) {
            sessionError(`❌ Failed to save session data for key ${sessionKey}:`, error)
        }
    }

    // Retrieve data with session isolation
    static getSessionData<T>(key: string, defaultValue: T): T {
        if (typeof window === 'undefined') return defaultValue

        const sessionKey = `${this.getSessionPrefix()}_${key}`
        try {
            const data = localStorage.getItem(sessionKey)
            if (data === null) return defaultValue
            return JSON.parse(data)
        } catch (error) {
            sessionError(`❌ Failed to load session data for key ${sessionKey}:`, error)
            return defaultValue
        }
    }

    // Clear all data for the current session
    static clearCurrentSessionData(): void {
        if (typeof window === 'undefined') return
        if (!this.activeSessionId || !this.sessionType) return

        const sessionPrefix = this.getSessionPrefix()
        const keysToRemove: string[] = []

        // Find all keys that belong to this session
        for (let i = 0; i < localStorage.length; i++) {
            const key = localStorage.key(i)
            if (key && key.startsWith(sessionPrefix)) {
                keysToRemove.push(key)
            }
        }

        // Remove all session keys
        keysToRemove.forEach((key) => {
            localStorage.removeItem(key)
        })
    }

    // Clear data for a specific session (cleanup utility)
    static clearSessionData(sessionId: string, type: 'guest' | 'auth'): void {
        if (typeof window === 'undefined') return

        const sessionPrefix = `nettrailer_${type}_${sessionId}`
        const keysToRemove: string[] = []

        // Find all keys that belong to this session
        for (let i = 0; i < localStorage.length; i++) {
            const key = localStorage.key(i)
            if (key && key.startsWith(sessionPrefix)) {
                keysToRemove.push(key)
            }
        }

        // Remove all session keys
        keysToRemove.forEach((key) => {
            localStorage.removeItem(key)
        })
    }

    // Get current session info
    static getCurrentSession(): { sessionId: string; type: 'guest' | 'auth' } | null {
        if (!this.activeSessionId || !this.sessionType) return null
        return {
            sessionId: this.activeSessionId,
            type: this.sessionType,
        }
    }

    // Check if there's data for a specific session
    static hasSessionData(sessionId: string, type: 'guest' | 'auth'): boolean {
        if (typeof window === 'undefined') return false

        const sessionPrefix = `nettrailer_${type}_${sessionId}`

        for (let i = 0; i < localStorage.length; i++) {
            const key = localStorage.key(i)
            if (key && key.startsWith(sessionPrefix)) {
                return true
            }
        }
        return false
    }

    // List all available sessions (debug utility)
    static getAllSessions(): Array<{
        sessionId: string
        type: 'guest' | 'auth'
        keyCount: number
    }> {
        if (typeof window === 'undefined') return []

        const sessions = new Map<string, { type: 'guest' | 'auth'; keyCount: number }>()

        for (let i = 0; i < localStorage.length; i++) {
            const key = localStorage.key(i)
            if (key && key.startsWith('nettrailer_')) {
                const parts = key.split('_')
                if (parts.length >= 4) {
                    const type = parts[1] as 'guest' | 'auth'
                    const sessionId = parts[2]
                    const sessionKey = `${type}_${sessionId}`

                    if (sessions.has(sessionKey)) {
                        sessions.get(sessionKey)!.keyCount++
                    } else {
                        sessions.set(sessionKey, { type, keyCount: 1 })
                    }
                }
            }
        }

        return Array.from(sessions.entries()).map(([sessionKey, data]) => {
            const [type, sessionId] = sessionKey.split('_')
            return {
                sessionId,
                type: type as 'guest' | 'auth',
                keyCount: data.keyCount,
            }
        })
    }

    // Force switch to a different session with cleanup
    static switchSession(newSessionId: string, newType: 'guest' | 'auth'): void {
        // Don't clear data, just switch active session
        this.activeSessionId = newSessionId
        this.sessionType = newType
    }
}
