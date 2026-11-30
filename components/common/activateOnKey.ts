import type { KeyboardEvent } from 'react'

/**
 * Keyboard handler for a non-button element that acts like a button or link:
 * Enter and Space run `action`, but only when the key was pressed on the
 * element itself, so a real button or link inside it keeps its own keys.
 */
export function activateOnKey<T extends HTMLElement>(action: () => void) {
    return (event: KeyboardEvent<T>) => {
        if (event.target !== event.currentTarget) return
        if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault()
            action()
        }
    }
}

/** Focus ring for clickable cards and rows, matching the app's focus-visible outline. */
export const FOCUS_RING =
    'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-400'
