import React, { useRef } from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { useFocusTrap } from '@/hooks/useFocusTrap'

function Harness({ open, paused = false }: { open: boolean; paused?: boolean }) {
    const ref = useRef<HTMLDivElement>(null)
    useFocusTrap(ref, open, { paused })
    return (
        <div>
            <button>outside</button>
            {open && (
                <div ref={ref} tabIndex={-1} role="dialog" aria-label="test dialog">
                    <button>first</button>
                    <button>last</button>
                </div>
            )}
        </div>
    )
}

describe('useFocusTrap', () => {
    it('moves focus into the dialog on open and back on close', () => {
        const { rerender } = render(<Harness open={false} />)
        const outside = screen.getByText('outside')
        outside.focus()
        rerender(<Harness open />)
        expect(screen.getByRole('dialog')).toHaveFocus()
        rerender(<Harness open={false} />)
        expect(outside).toHaveFocus()
    })

    it('wraps Tab from the last control to the first', () => {
        render(<Harness open />)
        screen.getByText('last').focus()
        fireEvent.keyDown(document, { key: 'Tab' })
        expect(screen.getByText('first')).toHaveFocus()
    })

    it('wraps Shift+Tab from the first control to the last', () => {
        render(<Harness open />)
        screen.getByText('first').focus()
        fireEvent.keyDown(document, { key: 'Tab', shiftKey: true })
        expect(screen.getByText('last')).toHaveFocus()
    })

    it('pulls focus back in when it has escaped the dialog', () => {
        render(<Harness open />)
        screen.getByText('outside').focus()
        fireEvent.keyDown(document, { key: 'Tab' })
        expect(screen.getByText('first')).toHaveFocus()
    })

    it('does not touch Tab while paused', () => {
        render(<Harness open paused />)
        screen.getByText('outside').focus()
        fireEvent.keyDown(document, { key: 'Tab' })
        expect(screen.getByText('outside')).toHaveFocus()
    })

    describe('two traps open at once', () => {
        // The inner dialog is rendered outside the outer one and is not told to pause it.
        function Two({
            outer,
            inner,
            opener = true,
        }: {
            outer: boolean
            inner: boolean
            opener?: boolean
        }) {
            const outerRef = useRef<HTMLDivElement>(null)
            const innerRef = useRef<HTMLDivElement>(null)
            useFocusTrap(outerRef, outer)
            useFocusTrap(innerRef, inner)
            return (
                <div>
                    <button>page</button>
                    {outer && (
                        <div ref={outerRef} tabIndex={-1} role="dialog" aria-label="outer">
                            {opener && <button>outer-open</button>}
                            <button>outer-last</button>
                        </div>
                    )}
                    {inner && (
                        <div ref={innerRef} tabIndex={-1} role="dialog" aria-label="inner">
                            <button>inner-first</button>
                            <button>inner-last</button>
                        </div>
                    )}
                </div>
            )
        }

        function openBoth() {
            const view = render(<Two outer inner={false} />)
            screen.getByText('outer-open').focus()
            view.rerender(<Two outer inner />)
            return view
        }

        it('lets Tab walk the inner dialog', () => {
            openBoth()
            expect(screen.getByRole('dialog', { name: 'inner' })).toHaveFocus()
            screen.getByText('inner-first').focus()
            // Tab between two controls of the inner dialog must be left to the browser;
            // a competing trap would cancel it and pull focus back to a first control
            expect(fireEvent.keyDown(document, { key: 'Tab' })).toBe(true)
            expect(screen.getByText('inner-first')).toHaveFocus()
            screen.getByText('inner-last').focus()
            fireEvent.keyDown(document, { key: 'Tab' })
            expect(screen.getByText('inner-first')).toHaveFocus()
        })

        it('wraps Shift+Tab inside the inner dialog only', () => {
            openBoth()
            screen.getByText('inner-first').focus()
            fireEvent.keyDown(document, { key: 'Tab', shiftKey: true })
            expect(screen.getByText('inner-last')).toHaveFocus()
            // Shift+Tab between two inner controls is left to the browser too
            expect(fireEvent.keyDown(document, { key: 'Tab', shiftKey: true })).toBe(true)
        })

        it('gives focus back into the outer dialog when the inner closes, and Tab is trapped there', () => {
            const view = openBoth()
            view.rerender(<Two outer inner={false} />)
            expect(screen.getByText('outer-open')).toHaveFocus()
            screen.getByText('outer-last').focus()
            fireEvent.keyDown(document, { key: 'Tab' })
            expect(screen.getByText('outer-open')).toHaveFocus()
        })

        it('keeps focus in the outer dialog when the control that opened the inner one is gone', () => {
            const view = openBoth()
            // The outer dialog re-renders its list as the inner one closes
            view.rerender(<Two outer inner={false} opener={false} />)
            expect(screen.getByRole('dialog', { name: 'outer' })).toHaveFocus()
        })

        it('returns focus to the opener when the outer closes after the inner', () => {
            const view = render(<Two outer={false} inner={false} />)
            screen.getByText('page').focus()
            view.rerender(<Two outer inner={false} />)
            screen.getByText('outer-open').focus()
            view.rerender(<Two outer inner />)
            view.rerender(<Two outer inner={false} />)
            view.rerender(<Two outer={false} inner={false} />)
            expect(screen.getByText('page')).toHaveFocus()
        })
    })
})
