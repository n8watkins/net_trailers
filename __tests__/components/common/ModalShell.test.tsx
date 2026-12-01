import React, { useState } from 'react'
import { act, fireEvent, render, screen } from '@testing-library/react'
import ModalShell from '@/components/common/ModalShell'
import { useEscapeKey } from '@/hooks/useEscapeKey'

function Shell({
    open,
    onClose = () => undefined,
    children,
}: {
    open: boolean
    onClose?: () => void
    children?: React.ReactNode
}) {
    return (
        <ModalShell open={open} onClose={onClose} zIndex={50000} backdropColor="rgba(0, 0, 0, 0.9)">
            {children ?? (
                <div role="dialog" aria-label="Title window">
                    <button type="button">inside</button>
                </div>
            )}
        </ModalShell>
    )
}

/** A window opened on top of the shell, closing on Escape through the shared layer stack. */
function LayerOnTop({ onEscape }: { onEscape: () => void }) {
    useEscapeKey(true, onEscape)
    return <div role="dialog" aria-label="Picker" />
}

afterEach(() => {
    document.body.removeAttribute('style')
})

describe('ModalShell', () => {
    it('renders its children in a portal on document.body only while open', () => {
        const { container, rerender } = render(
            <div data-testid="page">
                <Shell open={false} />
            </div>
        )
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

        rerender(
            <div data-testid="page">
                <Shell open />
            </div>
        )
        const dialog = screen.getByRole('dialog', { name: 'Title window' })
        expect(container.contains(dialog)).toBe(false)
        const root = dialog.parentElement as HTMLElement
        expect(root.parentElement).toBe(document.body)
        expect(root).toHaveAttribute('role', 'presentation')
        expect(root.style.zIndex).toBe('50000')
        expect(screen.getByTestId('modal-backdrop').style.backgroundColor).toBe(
            'rgba(0, 0, 0, 0.9)'
        )

        rerender(
            <div data-testid="page">
                <Shell open={false} />
            </div>
        )
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    it('mounts its children on open and unmounts them on close', () => {
        const mounts: string[] = []
        function Probe() {
            React.useEffect(() => {
                mounts.push('mount')
                return () => {
                    mounts.push('unmount')
                }
            }, [])
            return null
        }
        const { rerender } = render(
            <Shell open={false}>
                <Probe />
            </Shell>
        )
        expect(mounts).toEqual([])
        rerender(
            <Shell open>
                <Probe />
            </Shell>
        )
        expect(mounts).toEqual(['mount'])
        rerender(
            <Shell open={false}>
                <Probe />
            </Shell>
        )
        expect(mounts).toEqual(['mount', 'unmount'])
    })

    it('closes on a click on the backdrop but not on a click inside the window', () => {
        const onClose = jest.fn()
        render(<Shell open onClose={onClose} />)
        fireEvent.click(screen.getByText('inside'))
        expect(onClose).not.toHaveBeenCalled()
        fireEvent.click(screen.getByTestId('modal-backdrop'))
        expect(onClose).toHaveBeenCalledTimes(1)
    })

    it('locks page scroll while open and restores the exact previous value', () => {
        document.body.style.overflow = 'auto'
        const { rerender } = render(<Shell open={false} />)
        rerender(<Shell open />)
        expect(document.body.style.overflow).toBe('hidden')
        expect(document.body.style.paddingRight).toBe('')
        rerender(<Shell open={false} />)
        expect(document.body.style.overflow).toBe('auto')
    })

    it('removes the overflow it set when the page had none, also on unmount', () => {
        const { unmount } = render(<Shell open />)
        expect(document.body.style.overflow).toBe('hidden')
        unmount()
        expect(document.body.getAttribute('style') ?? '').toBe('')
    })

    it('keeps the page locked until the last of two open shells closes', () => {
        function Two({ first, second }: { first: boolean; second: boolean }) {
            return (
                <>
                    <Shell open={first} />
                    <Shell open={second} />
                </>
            )
        }
        const { rerender } = render(<Two first second />)
        expect(document.body.style.overflow).toBe('hidden')
        rerender(<Two first={false} second />)
        expect(document.body.style.overflow).toBe('hidden')
        rerender(<Two first={false} second={false} />)
        expect(document.body.style.overflow).toBe('')
    })

    it('hides the rest of the page from assistive technology while open', () => {
        const before = document.createElement('div')
        const alreadyHidden = document.createElement('div')
        alreadyHidden.setAttribute('aria-hidden', 'true')
        document.body.append(before, alreadyHidden)

        const { rerender } = render(<Shell open />)
        const root = screen.getByRole('dialog').parentElement as HTMLElement
        expect(before).toHaveAttribute('aria-hidden', 'true')
        expect(root).not.toHaveAttribute('aria-hidden')

        rerender(<Shell open={false} />)
        expect(before).not.toHaveAttribute('aria-hidden')
        // What was hidden before the window opened stays hidden
        expect(alreadyHidden).toHaveAttribute('aria-hidden', 'true')
        before.remove()
        alreadyHidden.remove()
    })

    it('closes on Escape once, and not on other keys', () => {
        const onClose = jest.fn()
        render(<Shell open onClose={onClose} />)
        fireEvent.keyDown(document, { key: 'Enter' })
        expect(onClose).not.toHaveBeenCalled()
        fireEvent.keyDown(screen.getByText('inside'), { key: 'Escape' })
        expect(onClose).toHaveBeenCalledTimes(1)
    })

    it('leaves Escape to a window opened on top of it', () => {
        const onClose = jest.fn()
        const onPickerEscape = jest.fn()
        function Stack() {
            const [picker, setPicker] = useState(false)
            return (
                <>
                    <Shell open onClose={onClose}>
                        <div role="dialog" aria-label="Title window">
                            <button type="button" onClick={() => setPicker(true)}>
                                open picker
                            </button>
                        </div>
                    </Shell>
                    {picker && (
                        <LayerOnTop
                            onEscape={() => {
                                onPickerEscape()
                                setPicker(false)
                            }}
                        />
                    )}
                </>
            )
        }
        render(<Stack />)
        fireEvent.click(screen.getByText('open picker'))
        act(() => {
            fireEvent.keyDown(document, { key: 'Escape' })
        })
        expect(onPickerEscape).toHaveBeenCalledTimes(1)
        expect(onClose).not.toHaveBeenCalled()

        fireEvent.keyDown(document, { key: 'Escape' })
        expect(onClose).toHaveBeenCalledTimes(1)
    })
})
