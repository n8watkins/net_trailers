'use client'

import React, { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useCanPortal } from '../../hooks/useCanPortal'

type Side = 'top' | 'bottom' | 'left' | 'right'
export type TooltipPlacement = Side | `${Side}-start` | `${Side}-end`

interface ToolTipModProps {
    children: React.ReactElement
    title: string
    /** Accepted for older call sites; the tooltip always anchors to its child. */
    anchorEl?: HTMLElement | null
    placement?: TooltipPlacement
}

/** Hover or keyboard focus this long before the bubble shows. */
const ENTER_DELAY_MS = 200
/** Gap between the child and the bubble's box. */
const OFFSET_PX = 10
/** Space between the box edge and the bubble on the child's side (24 after a long press). */
const SPACING_PX = 14
const TOUCH_SPACING_PX = 24
/** Margin on the bubble's other edges, part of the box kept inside the viewport. */
const EDGE_MARGIN_PX = 2
/** The arrow keeps this far from the bubble's corners. */
const ARROW_PADDING_PX = 4
/** Fade and grow in and out. */
const TRANSITION_MS = 200
const EASING = 'cubic-bezier(0.4, 0, 0.2, 1)'
/** A long press shows the bubble; it hides this long after the finger lifts. */
const TOUCH_ENTER_DELAY_MS = 700
const TOUCH_LEAVE_DELAY_MS = 1500
/** After a bubble hides, the next one within this time shows without the delay. */
const NEXT_WITHOUT_DELAY_MS = 800
const Z_INDEX_TOOLTIP = 60000 // above the title window (50000)

let anotherRecentlyOpen = false
let recentlyOpenTimer: ReturnType<typeof setTimeout> | undefined

type OpenSource = 'pointer' | 'focus' | 'touch'

interface Layout {
    x: number
    y: number
    side: Side
    arrow: number
}

interface Size {
    width: number
    height: number
}

const OPPOSITE: Record<Side, Side> = { top: 'bottom', bottom: 'top', left: 'right', right: 'left' }

const TRANSFORM_ORIGIN: Record<Side, string> = {
    top: 'center bottom',
    bottom: 'center top',
    left: 'right center',
    right: 'left center',
}

const HIDDEN_TRANSFORM = 'scale(0.75, 0.5625)'

function isVertical(side: Side): boolean {
    return side === 'top' || side === 'bottom'
}

/** The bubble's box: the bubble plus the spacing toward the child and the edge margins. */
function boxSize(side: Side, bubble: Size, spacing: number): Size {
    return isVertical(side)
        ? { width: bubble.width + 2 * EDGE_MARGIN_PX, height: bubble.height + spacing }
        : { width: bubble.width + spacing + EDGE_MARGIN_PX, height: bubble.height }
}

/** Padding that turns the bubble into its box, on the wrapper element. */
function boxPadding(side: Side, spacing: number): string {
    const m = EDGE_MARGIN_PX
    switch (side) {
        case 'top':
            return `0 ${m}px ${spacing}px`
        case 'bottom':
            return `${spacing}px ${m}px 0`
        case 'left':
            return `0 ${spacing}px 0 ${m}px`
        case 'right':
            return `0 ${m}px 0 ${spacing}px`
    }
}

function clamp(value: number, min: number, max: number): number {
    return Math.max(min, Math.min(value, max))
}

/**
 * Where the bubble's box goes for a child at `anchor`: on the preferred side,
 * flipped to the opposite side when it does not fit and that one does, slid
 * along the side to stay inside the viewport, with the arrow still pointing at
 * the child's centre. Coordinates are viewport pixels.
 */
export function computeTooltipLayout(
    anchor: Pick<DOMRect, 'top' | 'left' | 'right' | 'bottom' | 'width' | 'height'>,
    bubble: Size,
    arrowLength: number,
    placement: TooltipPlacement,
    viewport: Size,
    spacing = SPACING_PX
): Layout {
    const [preferred, align] = placement.split('-') as [Side, 'start' | 'end' | undefined]

    const mainAxis = (side: Side, box: Size): { x: number; y: number } => {
        switch (side) {
            case 'top':
                return { x: 0, y: anchor.top - OFFSET_PX - box.height }
            case 'bottom':
                return { x: 0, y: anchor.bottom + OFFSET_PX }
            case 'left':
                return { x: anchor.left - OFFSET_PX - box.width, y: 0 }
            case 'right':
                return { x: anchor.right + OFFSET_PX, y: 0 }
        }
    }
    const fits = (side: Side, box: Size): boolean => {
        const at = mainAxis(side, box)
        switch (side) {
            case 'top':
                return at.y >= 0
            case 'bottom':
                return at.y + box.height <= viewport.height
            case 'left':
                return at.x >= 0
            case 'right':
                return at.x + box.width <= viewport.width
        }
    }

    let side = preferred
    if (!fits(side, boxSize(side, bubble, spacing))) {
        const opposite = OPPOSITE[side]
        if (fits(opposite, boxSize(opposite, bubble, spacing))) side = opposite
    }
    const box = boxSize(side, bubble, spacing)
    let { x, y } = mainAxis(side, box)

    if (isVertical(side)) {
        x =
            align === 'start'
                ? anchor.left
                : align === 'end'
                  ? anchor.right - box.width
                  : anchor.left + anchor.width / 2 - box.width / 2
        x = clamp(x, 0, Math.max(0, viewport.width - box.width))
    } else {
        y =
            align === 'start'
                ? anchor.top
                : align === 'end'
                  ? anchor.bottom - box.height
                  : anchor.top + anchor.height / 2 - box.height / 2
        y = clamp(y, 0, Math.max(0, viewport.height - box.height))
    }

    const bubbleStart = isVertical(side) ? x + EDGE_MARGIN_PX : y // left and right boxes have no margin above or below the bubble
    const anchorCentre = isVertical(side)
        ? anchor.left + anchor.width / 2
        : anchor.top + anchor.height / 2
    const bubbleLength = isVertical(side) ? bubble.width : bubble.height
    const arrow = clamp(
        anchorCentre - bubbleStart - arrowLength / 2,
        ARROW_PADDING_PX,
        Math.max(ARROW_PADDING_PX, bubbleLength - arrowLength - ARROW_PADDING_PX)
    )

    return { x, y, side, arrow }
}

/** Round to the device's pixel grid so the text stays sharp. */
function snap(value: number): number {
    const ratio = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1
    return Math.round(value * ratio) / ratio
}

function isFocusVisible(element: Element): boolean {
    try {
        return element.matches(':focus-visible')
    } catch {
        // A browser without :focus-visible: show for any focus
        return true
    }
}

function prefersReducedMotion(): boolean {
    return (
        typeof window !== 'undefined' &&
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches
    )
}

function arrowStyle(side: Side, offset: number): React.CSSProperties {
    const base: React.CSSProperties = {
        position: 'absolute',
        overflow: 'hidden',
        boxSizing: 'border-box',
        color: 'white',
    }
    switch (side) {
        case 'top':
            return {
                ...base,
                width: '1em',
                height: '0.71em',
                bottom: 0,
                marginBottom: '-0.71em',
                left: offset,
            }
        case 'bottom':
            return {
                ...base,
                width: '1em',
                height: '0.71em',
                top: 0,
                marginTop: '-0.71em',
                left: offset,
            }
        case 'right':
            return {
                ...base,
                width: '0.71em',
                height: '1em',
                left: 0,
                marginLeft: '-0.71em',
                top: offset,
            }
        case 'left':
            return {
                ...base,
                width: '0.71em',
                height: '1em',
                right: 0,
                marginRight: '-0.71em',
                top: offset,
            }
    }
}

const ARROW_ORIGIN: Record<Side, string> = {
    top: '100% 0',
    bottom: '0 100%',
    right: '100% 100%',
    left: '0 0',
}

type ChildProps = React.HTMLAttributes<HTMLElement> & { ref?: React.Ref<HTMLElement> }

function setRef<T>(ref: React.Ref<T> | undefined, value: T | null): void {
    if (typeof ref === 'function') ref(value)
    else if (ref) (ref as React.RefObject<T | null>).current = value
}

/**
 * A small white tooltip with an arrow, shown above its child by default.
 *
 * It shows 200 ms after the pointer rests on the child or keyboard focus lands
 * on it (at once when another tooltip just closed), after a long press on touch
 * screens, and stays open while the pointer is over the bubble. It hides on
 * leave, blur, Escape and, when the pointer opened it, scroll. It renders on
 * document.body above the title window and stays inside the viewport. An empty
 * title shows nothing.
 *
 * The child keeps its own aria-label; when it has none it is named by the title,
 * and when its label says something else the title becomes its description.
 */
function ToolTipMod({ children, title, placement = 'top' }: ToolTipModProps) {
    const canPortal = useCanPortal()
    const tooltipId = useId()
    const descriptionId = useId()

    const [open, setOpen] = useState(false)
    // In the DOM: while open and while it fades out
    const [present, setPresent] = useState(false)
    // Showing at full size; false while it grows in or fades out
    const [shown, setShown] = useState(false)
    const [layout, setLayout] = useState<Layout | null>(null)
    const [touch, setTouch] = useState(false)

    const anchorRef = useRef<HTMLElement | null>(null)
    const boxRef = useRef<HTMLDivElement>(null)
    const bubbleRef = useRef<HTMLDivElement>(null)
    const arrowRef = useRef<HTMLSpanElement>(null)
    const sourceRef = useRef<OpenSource>('pointer')
    const enterTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
    const leaveTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
    const exitTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
    const touchTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
    const savedUserSelect = useRef<string | undefined>(undefined)

    const hasTitle = title.length > 0
    const spacing = touch ? TOUCH_SPACING_PX : SPACING_PX

    const clearTimers = useCallback(() => {
        clearTimeout(enterTimer.current)
        clearTimeout(leaveTimer.current)
        clearTimeout(touchTimer.current)
    }, [])

    const restoreUserSelect = useCallback(() => {
        if (savedUserSelect.current !== undefined) {
            document.body.style.webkitUserSelect = savedUserSelect.current
            savedUserSelect.current = undefined
        }
    }, [])

    const show = useCallback((source: OpenSource) => {
        sourceRef.current = source
        anotherRecentlyOpen = true
        clearTimeout(recentlyOpenTimer)
        clearTimeout(exitTimer.current)
        setTouch(source === 'touch')
        setOpen(true)
        setPresent(true)
    }, [])

    const hide = useCallback(() => {
        clearTimeout(enterTimer.current)
        clearTimeout(leaveTimer.current)
        clearTimeout(recentlyOpenTimer)
        recentlyOpenTimer = setTimeout(() => {
            anotherRecentlyOpen = false
        }, NEXT_WITHOUT_DELAY_MS)
        setOpen(false)
        setShown(false)
        clearTimeout(exitTimer.current)
        if (prefersReducedMotion()) {
            setPresent(false)
        } else {
            exitTimer.current = setTimeout(() => setPresent(false), TRANSITION_MS)
        }
    }, [])

    const scheduleShow = useCallback(
        (source: OpenSource) => {
            if (!hasTitle) return
            clearTimeout(enterTimer.current)
            clearTimeout(leaveTimer.current)
            enterTimer.current = setTimeout(
                () => show(source),
                anotherRecentlyOpen ? 0 : ENTER_DELAY_MS
            )
        },
        [hasTitle, show]
    )

    const scheduleHide = useCallback(
        (delay: number) => {
            clearTimeout(enterTimer.current)
            clearTimeout(leaveTimer.current)
            leaveTimer.current = setTimeout(hide, delay)
        },
        [hide]
    )

    const updateLayout = useCallback(() => {
        const anchor = anchorRef.current
        const bubble = bubbleRef.current
        if (!anchor || !bubble) return
        const side = placement.split('-')[0] as Side
        const arrow = arrowRef.current
        const arrowLength = arrow ? (isVertical(side) ? arrow.offsetWidth : arrow.offsetHeight) : 0
        const next = computeTooltipLayout(
            anchor.getBoundingClientRect(),
            // offset sizes ignore the grow transform, unlike getBoundingClientRect
            { width: bubble.offsetWidth, height: bubble.offsetHeight },
            arrowLength,
            placement,
            {
                width: document.documentElement.clientWidth,
                height: document.documentElement.clientHeight,
            },
            spacing
        )
        setLayout({ ...next, x: snap(next.x), y: snap(next.y) })
    }, [placement, spacing])

    // Measure and place the bubble before it paints, then let it grow in
    useLayoutEffect(() => {
        if (!present || !open) return
        updateLayout()
        // Reading the box flushes the start styles, so the change below transitions
        void boxRef.current?.offsetHeight
        setShown(true)
        // A new title changes the bubble's size, so it is placed again
    }, [present, open, updateLayout, title])

    // An empty title hides the bubble at once
    useLayoutEffect(() => {
        if (hasTitle) return
        clearTimers()
        clearTimeout(exitTimer.current)
        setOpen(false)
        setShown(false)
        setPresent(false)
    }, [hasTitle, clearTimers])

    // While open: Escape hides, resizing moves it, scrolling hides a pointer tooltip
    // (the pointer is no longer where it was) and moves a focus one with its child
    useEffect(() => {
        if (!open) return
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') hide()
        }
        const onScroll = () => {
            if (sourceRef.current === 'focus') updateLayout()
            else hide()
        }
        document.addEventListener('keydown', onKeyDown)
        window.addEventListener('resize', updateLayout)
        window.addEventListener('scroll', onScroll, { capture: true, passive: true })
        return () => {
            document.removeEventListener('keydown', onKeyDown)
            window.removeEventListener('resize', updateLayout)
            window.removeEventListener('scroll', onScroll, { capture: true })
        }
    }, [open, hide, updateLayout])

    useEffect(
        () => () => {
            clearTimers()
            clearTimeout(exitTimer.current)
            restoreUserSelect()
        },
        [clearTimers, restoreUserSelect]
    )

    const childProps = children.props as ChildProps
    const childRef = childProps.ref
    const ownLabel = childProps['aria-label']
    const hasOwnName = Boolean(ownLabel || childProps['aria-labelledby'])
    const describe =
        hasTitle &&
        canPortal &&
        hasOwnName &&
        (ownLabel ?? '').trim().toLowerCase() !== title.trim().toLowerCase()

    const handleRef = useCallback(
        (node: HTMLElement | null) => {
            anchorRef.current = node
            setRef(childRef, node)
        },
        [childRef]
    )

    const trigger = React.cloneElement(children as React.ReactElement<ChildProps>, {
        ref: handleRef,
        'aria-label': ownLabel ?? (hasTitle ? title : undefined),
        'aria-describedby':
            [childProps['aria-describedby'], describe ? descriptionId : undefined]
                .filter(Boolean)
                .join(' ') || undefined,
        onPointerEnter: (event: React.PointerEvent<HTMLElement>) => {
            childProps.onPointerEnter?.(event)
            if (event.pointerType !== 'touch') scheduleShow('pointer')
        },
        onPointerLeave: (event: React.PointerEvent<HTMLElement>) => {
            childProps.onPointerLeave?.(event)
            if (event.pointerType !== 'touch') scheduleHide(0)
        },
        onPointerDown: (event: React.PointerEvent<HTMLElement>) => {
            childProps.onPointerDown?.(event)
            if (event.pointerType !== 'touch' || !hasTitle) return
            clearTimers()
            restoreUserSelect()
            // Keep iOS from selecting text during the long press
            savedUserSelect.current = document.body.style.webkitUserSelect
            document.body.style.webkitUserSelect = 'none'
            touchTimer.current = setTimeout(() => {
                restoreUserSelect()
                show('touch')
            }, TOUCH_ENTER_DELAY_MS)
        },
        onPointerUp: (event: React.PointerEvent<HTMLElement>) => {
            childProps.onPointerUp?.(event)
            if (event.pointerType !== 'touch') return
            clearTimeout(touchTimer.current)
            restoreUserSelect()
            scheduleHide(TOUCH_LEAVE_DELAY_MS)
        },
        onPointerCancel: (event: React.PointerEvent<HTMLElement>) => {
            childProps.onPointerCancel?.(event)
            if (event.pointerType !== 'touch') return
            clearTimeout(touchTimer.current)
            restoreUserSelect()
            scheduleHide(TOUCH_LEAVE_DELAY_MS)
        },
        onFocus: (event: React.FocusEvent<HTMLElement>) => {
            childProps.onFocus?.(event)
            if (isFocusVisible(event.currentTarget)) scheduleShow('focus')
        },
        onBlur: (event: React.FocusEvent<HTMLElement>) => {
            childProps.onBlur?.(event)
            scheduleHide(0)
        },
    })

    const side = layout?.side ?? (placement.split('-')[0] as Side)
    const transition =
        !present || prefersReducedMotion()
            ? 'none'
            : shown
              ? `opacity ${TRANSITION_MS}ms ${EASING} 0ms, transform ${Math.round(TRANSITION_MS * 0.666)}ms ${EASING} 0ms`
              : `opacity ${TRANSITION_MS}ms ${EASING} 0ms, transform ${Math.round(TRANSITION_MS * 0.666)}ms ${EASING} ${Math.round(TRANSITION_MS * 0.333)}ms`

    // One shape whether or not portals can render yet, so the child never remounts
    return (
        <>
            {trigger}
            {describe &&
                createPortal(
                    <span id={descriptionId} hidden>
                        {title}
                    </span>,
                    document.body
                )}
            {present &&
                hasTitle &&
                canPortal &&
                createPortal(
                    <div
                        ref={boxRef}
                        data-placement={side}
                        style={{
                            position: 'fixed',
                            top: 0,
                            left: 0,
                            transform: `translate(${layout?.x ?? 0}px, ${layout?.y ?? 0}px)`,
                            zIndex: Z_INDEX_TOOLTIP,
                            padding: boxPadding(side, spacing),
                            pointerEvents: open ? 'auto' : 'none',
                        }}
                        onPointerEnter={(event) => {
                            if (event.pointerType !== 'touch') clearTimeout(leaveTimer.current)
                        }}
                        onPointerLeave={(event) => {
                            if (event.pointerType !== 'touch') scheduleHide(0)
                        }}
                    >
                        <div
                            ref={bubbleRef}
                            id={tooltipId}
                            role="tooltip"
                            style={{
                                position: 'relative',
                                maxWidth: 300,
                                overflowWrap: 'break-word',
                                padding: '8px 12px',
                                borderRadius: 4,
                                backgroundColor: 'white',
                                color: '#141414',
                                boxShadow: '0 4px 12px rgba(0,0,0,0.4)',
                                fontFamily: '"Roboto", "Helvetica", "Arial", sans-serif',
                                fontSize: '0.875rem',
                                fontWeight: 600,
                                lineHeight: touch ? '1.14286em' : undefined,
                                transformOrigin: TRANSFORM_ORIGIN[side],
                                opacity: shown ? 1 : 0,
                                transform: shown ? 'none' : HIDDEN_TRANSFORM,
                                transition,
                            }}
                        >
                            {title}
                            <span
                                ref={arrowRef}
                                aria-hidden="true"
                                style={arrowStyle(side, layout?.arrow ?? 0)}
                            >
                                <span
                                    style={{
                                        display: 'block',
                                        width: '100%',
                                        height: '100%',
                                        margin: 'auto',
                                        backgroundColor: 'currentColor',
                                        transform: 'rotate(45deg)',
                                        transformOrigin: ARROW_ORIGIN[side],
                                    }}
                                />
                            </span>
                        </div>
                    </div>,
                    document.body
                )}
        </>
    )
}

export default ToolTipMod
