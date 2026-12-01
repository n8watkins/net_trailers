import React, { useState } from 'react'
import { act, createEvent, fireEvent, render, screen } from '@testing-library/react'
import ToolTipMod, { computeTooltipLayout } from '@/components/common/ToolTipMod'

/** jsdom has no PointerEvent, so the pointer type is set on the event by hand. */
function touchEvent(type: 'pointerEnter' | 'pointerDown' | 'pointerUp', element: Element) {
    const event = createEvent[type](element)
    Object.defineProperty(event, 'pointerType', { value: 'touch' })
    fireEvent(element, event)
}

function advance(ms: number) {
    act(() => {
        jest.advanceTimersByTime(ms)
    })
}

beforeEach(() => {
    jest.useFakeTimers()
})

afterEach(() => {
    // Let the "next one shows at once" window of the last test run out
    advance(2000)
    jest.useRealTimers()
})

describe('ToolTipMod', () => {
    it('shows 200 ms after the pointer rests on the child, on document.body above the title window', () => {
        render(
            <ToolTipMod title="Add to Lists">
                <button aria-label="Add to lists">+</button>
            </ToolTipMod>
        )
        fireEvent.pointerEnter(screen.getByRole('button'))
        advance(150)
        expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()
        advance(50)
        const tooltip = screen.getByRole('tooltip')
        expect(tooltip).toHaveTextContent('Add to Lists')
        const box = tooltip.parentElement as HTMLElement
        expect(box.parentElement).toBe(document.body)
        expect(box.style.zIndex).toBe('60000')
        expect(box).toHaveAttribute('data-placement', 'top')
    })

    it('hides when the pointer leaves the child', () => {
        render(
            <ToolTipMod title="Like">
                <button>like</button>
            </ToolTipMod>
        )
        const button = screen.getByRole('button')
        fireEvent.pointerEnter(button)
        advance(200)
        expect(screen.getByRole('tooltip')).toBeInTheDocument()
        fireEvent.pointerLeave(button)
        advance(250)
        expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()
    })

    it('stays open while the pointer is over the bubble', () => {
        render(
            <ToolTipMod title="Hide">
                <button aria-label="Hide from recommendations">h</button>
            </ToolTipMod>
        )
        const button = screen.getByRole('button')
        fireEvent.pointerEnter(button)
        advance(200)
        const box = screen.getByRole('tooltip').parentElement as HTMLElement
        fireEvent.pointerLeave(button)
        fireEvent.pointerEnter(box)
        advance(1000)
        expect(screen.getByRole('tooltip')).toBeInTheDocument()
        fireEvent.pointerLeave(box)
        advance(250)
        expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()
    })

    it('shows on keyboard focus and hides on blur', () => {
        render(
            <ToolTipMod title="Mute">
                <button aria-label="Mute">m</button>
            </ToolTipMod>
        )
        const button = screen.getByRole('button')
        act(() => button.focus())
        advance(200)
        expect(screen.getByRole('tooltip')).toHaveTextContent('Mute')
        act(() => button.blur())
        advance(250)
        expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()
    })

    it('hides on Escape', () => {
        render(
            <ToolTipMod title="Fullscreen">
                <button aria-label="Fullscreen">f</button>
            </ToolTipMod>
        )
        fireEvent.pointerEnter(screen.getByRole('button'))
        advance(200)
        fireEvent.keyDown(document, { key: 'Escape' })
        advance(250)
        expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()
    })

    it('hides a pointer tooltip when the page scrolls', () => {
        render(
            <ToolTipMod title="Like">
                <button>like</button>
            </ToolTipMod>
        )
        fireEvent.pointerEnter(screen.getByRole('button'))
        advance(200)
        fireEvent.scroll(document)
        advance(250)
        expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()
    })

    it('never shows for an empty title, and hides at once when the title empties', () => {
        function Toggle() {
            const [title, setTitle] = useState('Add to Lists')
            return (
                <ToolTipMod title={title}>
                    <button onClick={() => setTitle('')}>lists</button>
                </ToolTipMod>
            )
        }
        render(<Toggle />)
        const button = screen.getByRole('button')
        fireEvent.pointerEnter(button)
        advance(200)
        expect(screen.getByRole('tooltip')).toBeInTheDocument()
        fireEvent.click(button)
        expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()
        // The same button stays in the page (it is not remounted)
        expect(screen.getByRole('button')).toBe(button)

        fireEvent.pointerLeave(button)
        advance(1000)
        fireEvent.pointerEnter(button)
        advance(1000)
        expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()
        expect(button).not.toHaveAttribute('aria-label')
    })

    it('keeps the child’s own aria-label and describes it with the title', () => {
        render(
            <ToolTipMod title="Open a random title">
                <button aria-label="Surprise me">s</button>
            </ToolTipMod>
        )
        const button = screen.getByRole('button', { name: 'Surprise me' })
        expect(button).toHaveAttribute('aria-label', 'Surprise me')
        expect(button).toHaveAccessibleDescription('Open a random title')
    })

    it('names a child that has no label of its own by the title', () => {
        render(
            <ToolTipMod title="Remove from Liked" placement="right">
                <button>
                    <svg />
                </button>
            </ToolTipMod>
        )
        const button = screen.getByRole('button', { name: 'Remove from Liked' })
        expect(button).not.toHaveAttribute('aria-describedby')
    })

    it('keeps the child’s own handlers and ref', () => {
        const onPointerEnter = jest.fn()
        const onFocus = jest.fn()
        const ref = React.createRef<HTMLButtonElement>()
        render(
            <ToolTipMod title="Like">
                <button ref={ref} onPointerEnter={onPointerEnter} onFocus={onFocus}>
                    like
                </button>
            </ToolTipMod>
        )
        const button = screen.getByRole('button')
        expect(ref.current).toBe(button)
        fireEvent.pointerEnter(button)
        act(() => button.focus())
        expect(onPointerEnter).toHaveBeenCalledTimes(1)
        expect(onFocus).toHaveBeenCalledTimes(1)
    })

    it('does not show on a tap, but does on a long press', () => {
        render(
            <ToolTipMod title="Like">
                <button>like</button>
            </ToolTipMod>
        )
        const button = screen.getByRole('button')
        touchEvent('pointerEnter', button)
        touchEvent('pointerDown', button)
        advance(100)
        touchEvent('pointerUp', button)
        advance(1000)
        expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()

        touchEvent('pointerDown', button)
        advance(700)
        expect(screen.getByRole('tooltip')).toBeInTheDocument()
        touchEvent('pointerUp', button)
        advance(1500 + 250)
        expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()
    })

    it('shows the next tooltip at once right after one closed', () => {
        render(
            <>
                <ToolTipMod title="First">
                    <button>one</button>
                </ToolTipMod>
                <ToolTipMod title="Second">
                    <button>two</button>
                </ToolTipMod>
            </>
        )
        const [one, two] = screen.getAllByRole('button')
        fireEvent.pointerEnter(one)
        advance(200)
        fireEvent.pointerLeave(one)
        fireEvent.pointerEnter(two)
        advance(0)
        // The first one is still fading out; the second is already there
        expect(screen.getByText('Second')).toHaveAttribute('role', 'tooltip')
    })
})

describe('computeTooltipLayout', () => {
    const viewport = { width: 1000, height: 800 }
    const bubble = { width: 100, height: 36 }
    const anchor = (left: number, top: number, size = 40) => ({
        left,
        top,
        right: left + size,
        bottom: top + size,
        width: size,
        height: size,
    })

    it('centres the bubble 10 px plus its 14 px spacing above the child', () => {
        const layout = computeTooltipLayout(anchor(480, 400), bubble, 14, 'top', viewport)
        expect(layout.side).toBe('top')
        // box: 104 x 50, bottom edge 10 px above the child
        expect(layout.y).toBe(400 - 10 - 50)
        expect(layout.x).toBe(500 - 52)
        // arrow centred on the child: 500 - (448 + 2) - 7
        expect(layout.arrow).toBe(43)
    })

    it('flips below the child when there is no room above', () => {
        const layout = computeTooltipLayout(anchor(480, 20), bubble, 14, 'top', viewport)
        expect(layout.side).toBe('bottom')
        expect(layout.y).toBe(60 + 10)
    })

    it('slides inside the viewport and keeps the arrow on the child', () => {
        const layout = computeTooltipLayout(anchor(0, 400, 20), bubble, 14, 'top', viewport)
        expect(layout.x).toBe(0)
        // child centre 10, bubble starts at 2: arrow clamped to its 4 px padding
        expect(layout.arrow).toBe(4)
    })

    it('places to the right, flipping left at the right edge', () => {
        const right = computeTooltipLayout(anchor(100, 400), bubble, 14, 'right', viewport)
        expect(right.side).toBe('right')
        expect(right.x).toBe(150)
        expect(right.y).toBe(420 - 18)
        const left = computeTooltipLayout(anchor(900, 400), bubble, 14, 'right', viewport)
        expect(left.side).toBe('left')
        expect(left.x).toBe(900 - 10 - 116)
    })
})
