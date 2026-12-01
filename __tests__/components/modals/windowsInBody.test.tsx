/**
 * Windows opened from a settings section render straight into document.body
 * (components/common/BodyPortal.tsx). The settings panel has a backdrop filter,
 * which makes it the containing block for fixed elements: a window rendered
 * inside it was centred in the panel, not the screen, and could be clipped.
 *
 * Each window is rendered inside a stand-in for that panel and must end up
 * outside it, as a direct child of the body.
 */

import { fireEvent, render, screen } from '@testing-library/react'

import ShareModal from '@/components/sharing/ShareModal'
import ManageSharesModal from '@/components/sharing/ManageSharesModal'
import InfoModal from '@/components/modals/InfoModal'
import ConfirmationModal from '@/components/modals/ConfirmationModal'
import ChildSafetyPINModal from '@/components/settings/ChildSafetyPINModal'
import type { ShareableLink } from '@/types/sharing'

jest.mock('next/navigation', () => ({
    useRouter: () => ({ push: jest.fn(), prefetch: jest.fn() }),
    usePathname: () => '/settings/share',
}))

const SHARE: ShareableLink = {
    id: '3f2b8c1e-9a4d-4e7f-8b2a-1c3d5e7f9a0b',
    collectionId: 'c1',
    userId: 'u1',
    collectionName: 'Weekend picks',
    itemCount: 3,
    createdAt: 1,
    expiresAt: null,
    isActive: true,
    viewCount: 2,
    allowDuplicates: true,
    settings: { visibility: 'link-only', showOwnerName: true, allowComments: false },
}

jest.mock('@/lib/authenticatedFetch', () => ({
    authenticatedFetch: jest.fn(async () => ({
        ok: true,
        json: async () => ({
            success: true,
            shares: [SHARE],
            stats: { totalShares: 1, activeShares: 1, totalViews: 2 },
        }),
    })),
}))

/** Renders `ui` inside a stand-in for the settings panel and returns that panel. */
function renderInPanel(ui: React.ReactElement) {
    const { container } = render(
        <div data-testid="settings-panel" className="backdrop-blur-lg overflow-hidden">
            {ui}
        </div>
    )
    return container.querySelector('[data-testid="settings-panel"]') as HTMLElement
}

/** The window's outermost element (the fixed backdrop) for a dialog. */
function windowOf(dialog: HTMLElement): HTMLElement {
    let node: HTMLElement = dialog
    while (node.parentElement && node.parentElement !== document.body) {
        node = node.parentElement
    }
    return node
}

function expectInBody(dialog: HTMLElement, panel: HTMLElement) {
    expect(panel.contains(dialog)).toBe(false)
    expect(windowOf(dialog).parentElement).toBe(document.body)
    expect(windowOf(dialog).className).toContain('fixed')
}

describe('windows opened from settings render in document.body', () => {
    it('the Share window', () => {
        const panel = renderInPanel(
            <ShareModal
                isOpen
                onClose={jest.fn()}
                collectionId="c1"
                collectionName="Weekend picks"
                share={SHARE}
            />
        )
        expectInBody(screen.getByRole('dialog', { name: 'Share collection' }), panel)
    })

    it('Manage Shares, and the Share window it opens on top of it', async () => {
        const panel = renderInPanel(<ManageSharesModal isOpen onClose={jest.fn()} />)
        const outer = screen.getByRole('dialog', { name: 'Manage Shares' })
        expectInBody(outer, panel)

        fireEvent.click(await screen.findByRole('button', { name: 'Manage' }))
        const inner = screen.getByRole('dialog', { name: 'Share collection' })
        expectInBody(inner, panel)

        // Same z-index, so the later one must come later in the body to be on top
        const children = Array.from(document.body.children)
        expect(children.indexOf(windowOf(inner))).toBeGreaterThan(children.indexOf(windowOf(outer)))
    })

    it('the information window', () => {
        const panel = renderInPanel(
            <InfoModal
                isOpen
                onClose={jest.fn()}
                onConfirm={jest.fn()}
                title="Sign in needed"
                message="x"
            />
        )
        expectInBody(screen.getByRole('dialog'), panel)
    })

    it('the confirmation window (delete account, clear data)', () => {
        const panel = renderInPanel(
            <ConfirmationModal
                isOpen
                onClose={jest.fn()}
                onConfirm={jest.fn()}
                title="Delete account"
                message="x"
                confirmText="x"
            />
        )
        expectInBody(screen.getByRole('dialog'), panel)
    })

    it('the child safety PIN window', () => {
        const panel = renderInPanel(
            <ChildSafetyPINModal mode="create" isOpen onClose={jest.fn()} />
        )
        expectInBody(screen.getByRole('dialog'), panel)
    })
})
