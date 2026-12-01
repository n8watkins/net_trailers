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
})
