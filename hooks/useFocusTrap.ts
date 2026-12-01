import { useEffect, useRef, type RefObject } from 'react'

const FOCUSABLE = [
    'a[href]',
    'button:not([disabled])',
    'input:not([disabled])',
    'select:not([disabled])',
    'textarea:not([disabled])',
    '[tabindex]:not([tabindex="-1"])',
].join(',')

/**
 * Focusable elements inside `root` that are actually rendered, so a section
 * collapsed with display:none (the phone's "Under the hood") is skipped.
 * Environments without checkVisibility (jsdom) keep every candidate.
 */
export function focusableWithin(root: HTMLElement): HTMLElement[] {
    return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
        (el) =>
            !el.closest('[hidden]') &&
            (typeof el.checkVisibility !== 'function' || el.checkVisibility())
    )
}

interface TrapLayer {
    paused: boolean
    /** The dialog this trap keeps focus in, while it is open. */
    container: HTMLElement | null
}

/**
 * Stack of open traps. Only the most recently activated trap acts on Tab, so a
 * dialog opened on top of another one is not fought over by the one below.
 * If the top trap is paused, no trap acts (the window above it is not trapped).
 */
const trapLayers: TrapLayer[] = []

/**
 * Keep Tab and Shift+Tab inside a dialog while it is open, move focus into it
 * on open, and give focus back to whatever had it before on close.
 *
 * The container itself should have tabIndex={-1} so it can take the first focus
 * without lighting up a ring on a button.
 *
 * `paused` lets a window that opens its own window on top (rendered elsewhere
 * in the page) stop pulling Tab back while that one is open, without giving
 * focus back to the page behind.
 */
export function useFocusTrap(
    containerRef: RefObject<HTMLElement | null>,
    isOpen: boolean,
    options: { paused?: boolean } = {}
): void {
    const layerRef = useRef<TrapLayer>({ paused: !!options.paused, container: null })
    useEffect(() => {
        layerRef.current.paused = !!options.paused
    }, [options.paused])

    useEffect(() => {
        if (!isOpen) return
        const container = containerRef.current
        if (!container) return

        const previous =
            document.activeElement instanceof HTMLElement ? document.activeElement : null
        const layer = layerRef.current
        layer.container = container
        trapLayers.push(layer)
        container.focus({ preventScroll: true })

        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key !== 'Tab' || layer.paused) return
            if (trapLayers[trapLayers.length - 1] !== layer) return
            const items = focusableWithin(container)
            if (items.length === 0) {
                event.preventDefault()
                container.focus()
                return
            }
            const first = items[0]
            const last = items[items.length - 1]
            const active = document.activeElement
            const inside = active instanceof Node && container.contains(active)
            if (event.shiftKey && (active === first || active === container || !inside)) {
                event.preventDefault()
                last.focus()
            } else if (!event.shiftKey && (active === last || !inside)) {
                event.preventDefault()
                first.focus()
            }
        }

        document.addEventListener('keydown', onKeyDown)
        return () => {
            document.removeEventListener('keydown', onKeyDown)
            const index = trapLayers.indexOf(layer)
            if (index !== -1) trapLayers.splice(index, 1)
            layer.container = null
            if (previous && previous.isConnected) {
                previous.focus({ preventScroll: true })
                return
            }
            // What opened this dialog is gone (the dialog below re-rendered it):
            // keep focus in the dialog below instead of dropping it on the page.
            const below = trapLayers[trapLayers.length - 1]?.container
            if (below && below.isConnected) below.focus({ preventScroll: true })
        }
    }, [containerRef, isOpen])
}
