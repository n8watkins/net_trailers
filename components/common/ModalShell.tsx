'use client'

import React, { useLayoutEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { useCanPortal } from '../../hooks/useCanPortal'
import { useEscapeKey } from '../../hooks/useEscapeKey'

/**
 * Shells that are open right now, oldest first. Only the newest one stays visible
 * to assistive technology, and the page scroll lock lasts until the last one
 * closes, so two windows open at once (a page that mounts its own title window
 * next to the global one) cannot leave the page locked or hidden.
 */
const openRoots: HTMLElement[] = []
/** Body children this module set aria-hidden on, so it only ever undoes its own. */
let hiddenByShells = new Set<Element>()
let restoreScroll: (() => void) | null = null

/** Tags that may sit directly in body but must not carry aria-hidden. */
const ARIA_HIDDEN_FORBIDDEN = new Set([
    'TEMPLATE',
    'SCRIPT',
    'STYLE',
    'LINK',
    'MAP',
    'META',
    'NOSCRIPT',
    'PICTURE',
    'COL',
    'COLGROUP',
    'PARAM',
    'SLOT',
    'SOURCE',
    'TRACK',
])

function ariaHiddenForbidden(element: Element): boolean {
    return (
        ARIA_HIDDEN_FORBIDDEN.has(element.tagName) ||
        (element.tagName === 'INPUT' && element.getAttribute('type') === 'hidden')
    )
}

/**
 * Hide everything in body from assistive technology except the newest open shell.
 * Elements that were already aria-hidden before a shell opened are left alone.
 */
function syncAriaHidden(): void {
    const top = openRoots[openRoots.length - 1]
    const next = new Set<Element>()
    if (top) {
        Array.from(document.body.children).forEach((element) => {
            if (element === top || ariaHiddenForbidden(element)) return
            if (!hiddenByShells.has(element) && element.getAttribute('aria-hidden') === 'true') {
                return
            }
            next.add(element)
        })
    }
    hiddenByShells.forEach((element) => {
        if (!next.has(element)) element.removeAttribute('aria-hidden')
    })
    next.forEach((element) => element.setAttribute('aria-hidden', 'true'))
    if (top) top.removeAttribute('aria-hidden')
    hiddenByShells = next
}

/**
 * Stop the page behind from scrolling. Only overflow is set: html keeps a stable
 * scrollbar gutter (styles/globals.css), so the page does not shift sideways and
 * needs no padding to make up for the scrollbar.
 */
function lockScroll(): () => void {
    const body = document.body
    const saved = [
        ['overflow', body.style.overflow],
        ['overflow-x', body.style.overflowX],
        ['overflow-y', body.style.overflowY],
    ] as const
    body.style.overflow = 'hidden'
    return () => {
        saved.forEach(([property, value]) => {
            if (value) body.style.setProperty(property, value)
            else body.style.removeProperty(property)
        })
    }
}

function addShell(root: HTMLElement): void {
    openRoots.push(root)
    if (!restoreScroll) restoreScroll = lockScroll()
    syncAriaHidden()
}

function removeShell(root: HTMLElement): void {
    const index = openRoots.indexOf(root)
    if (index === -1) return
    openRoots.splice(index, 1)
    syncAriaHidden()
    if (openRoots.length === 0 && restoreScroll) {
        restoreScroll()
        restoreScroll = null
    }
}

interface ModalShellProps {
    open: boolean
    /** Called on a click on the backdrop itself and on Escape while this is the top layer. */
    onClose: () => void
    zIndex: number
    /** Colour of the full-screen backdrop behind the window. */
    backdropColor?: string
    children: React.ReactNode
}

/**
 * A full-screen window layer rendered on document.body: a fading backdrop, the
 * children on top of it, page scroll locked and the rest of the page hidden from
 * assistive technology while it is open. Children mount when it opens and unmount
 * the moment it closes.
 *
 * Focus is left to the window inside (role="dialog" with useFocusTrap).
 */
export default function ModalShell({
    open,
    onClose,
    zIndex,
    backdropColor = 'rgba(0, 0, 0, 0.5)',
    children,
}: ModalShellProps) {
    const canPortal = useCanPortal()
    const rootRef = useRef<HTMLDivElement>(null)
    const mounted = open && canPortal

    useEscapeKey(mounted, onClose)

    useLayoutEffect(() => {
        const root = rootRef.current
        if (!mounted || !root) return
        addShell(root)
        return () => removeShell(root)
    }, [mounted])

    if (!mounted) return null

    return createPortal(
        <div ref={rootRef} role="presentation" className="fixed inset-0" style={{ zIndex }}>
            <div
                aria-hidden="true"
                data-testid="modal-backdrop"
                className="modal-backdrop-enter fixed inset-0"
                style={{
                    zIndex: -1,
                    backgroundColor: backdropColor,
                    WebkitTapHighlightColor: 'transparent',
                }}
                onClick={(event) => {
                    if (event.target === event.currentTarget) onClose()
                }}
            />
            {children}
        </div>,
        document.body
    )
}
