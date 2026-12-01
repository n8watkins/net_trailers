import { useSyncExternalStore } from 'react'

function subscribeNever(): () => void {
    return () => undefined
}

/**
 * False while rendering on the server and while hydrating, true on the client
 * after that: the moment a portal onto document.body can be rendered without a
 * hydration mismatch.
 */
export function useCanPortal(): boolean {
    return useSyncExternalStore(
        subscribeNever,
        () => true,
        () => false
    )
}
