import { fireEvent, render, screen, waitFor } from '@testing-library/react'

import { ReportModal } from '@/components/forum/ReportModal'

const showError = jest.fn()
jest.mock('@/hooks/useToast', () => ({ useToast: () => ({ showError }) }))

function setup(onReport = jest.fn().mockResolvedValue(undefined)) {
    const onClose = jest.fn()
    render(<ReportModal isOpen onClose={onClose} contentType="reply" onReport={onReport} />)
    return { onReport, onClose }
}

beforeEach(() => showError.mockClear())

describe('ReportModal', () => {
    it('is a labelled modal dialog', () => {
        setup()
        const dialog = screen.getByRole('dialog', { name: 'Report reply' })
        expect(dialog).toHaveAttribute('aria-modal', 'true')
        expect(screen.getByRole('button', { name: 'Close' })).toBeInTheDocument()
        expect(screen.getByLabelText(/Additional details/)).toBeInTheDocument()
    })

    it('renders nothing when closed', () => {
        render(
            <ReportModal
                isOpen={false}
                onClose={jest.fn()}
                contentType="poll"
                onReport={jest.fn()}
            />
        )
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    it('needs a reason, marks the chosen one pressed, then submits and shows success', async () => {
        const { onReport } = setup()
        const submit = screen.getByRole('button', { name: 'Submit Report' })
        expect(submit).toBeDisabled()

        const spam = screen.getByRole('button', { name: /Spam/ })
        expect(spam).toHaveAttribute('aria-pressed', 'false')
        fireEvent.click(spam)
        expect(spam).toHaveAttribute('aria-pressed', 'true')

        fireEvent.change(screen.getByLabelText(/Additional details/), {
            target: { value: 'ads everywhere' },
        })
        fireEvent.click(submit)

        await waitFor(() => expect(onReport).toHaveBeenCalledWith('spam', 'ads everywhere'))
        expect(await screen.findByText('Report Submitted')).toBeInTheDocument()
        expect(showError).not.toHaveBeenCalled()
    })

    it('shows a toast and keeps the form when sending fails', async () => {
        const { onReport } = setup(jest.fn().mockRejectedValue(new Error('Too many requests')))
        jest.spyOn(console, 'error').mockImplementation(() => undefined)

        fireEvent.click(screen.getByRole('button', { name: /Harassment/ }))
        fireEvent.click(screen.getByRole('button', { name: 'Submit Report' }))

        await waitFor(() =>
            expect(showError).toHaveBeenCalledWith(
                'Could not send your report',
                'Too many requests'
            )
        )
        expect(onReport).toHaveBeenCalledTimes(1)
        expect(screen.queryByText('Report Submitted')).not.toBeInTheDocument()
        expect(screen.getByRole('button', { name: 'Submit Report' })).toBeEnabled()
    })

    it('closes with Escape and the close button', () => {
        const { onClose } = setup()
        fireEvent.keyDown(document, { key: 'Escape' })
        expect(onClose).toHaveBeenCalledTimes(1)
        fireEvent.click(screen.getByRole('button', { name: 'Close' }))
        expect(onClose).toHaveBeenCalledTimes(2)
    })
})
