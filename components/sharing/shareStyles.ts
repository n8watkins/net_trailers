/**
 * The share dialogs' and shared page's control styles: the site's brand red
 * for the main action, zinc for the rest, and a visible focus ring on every
 * control for keyboard users.
 */

/** Focus ring for controls on the dialogs' zinc-900 surface. */
export const FOCUS_RING =
    'focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-400 focus-visible:ring-offset-2 focus-visible:ring-offset-zinc-900'

/** The one main action: solid brand red. */
export const PRIMARY_BUTTON = `inline-flex items-center justify-center gap-2 rounded-lg bg-brand-500 px-5 py-3 font-semibold text-white transition-colors hover:bg-brand-400 disabled:cursor-not-allowed disabled:opacity-50 ${FOCUS_RING}`

/** Everything else: a quiet zinc button. */
export const SECONDARY_BUTTON = `inline-flex items-center justify-center gap-2 rounded-lg bg-zinc-800 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-zinc-700 disabled:cursor-not-allowed disabled:opacity-50 ${FOCUS_RING}`

/** An icon-only close button in a dialog header. */
export const CLOSE_BUTTON = `rounded-lg p-2 text-gray-400 transition-colors hover:bg-zinc-800 hover:text-white ${FOCUS_RING}`

/** A dialog's panel: the same surface as the site's other dialogs. */
export const DIALOG_PANEL =
    'relative w-full rounded-xl border border-zinc-800 bg-zinc-900 shadow-2xl outline-none max-h-[90vh] overflow-y-auto'

/** The dimmed backdrop and centring wrapper of a dialog. */
export const DIALOG_BACKDROP =
    'fixed inset-0 z-modal flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm'

/** A link's state as a small pill. */
export function statusPill(state: 'active' | 'off' | 'expired'): {
    label: string
    className: string
} {
    switch (state) {
        case 'active':
            return {
                label: 'Active',
                className: 'bg-green-500/15 text-green-400 ring-1 ring-inset ring-green-500/30',
            }
        case 'expired':
            return {
                label: 'Expired',
                className: 'bg-amber-500/15 text-amber-300 ring-1 ring-inset ring-amber-500/30',
            }
        case 'off':
            return {
                label: 'Off',
                className: 'bg-zinc-700/60 text-gray-300 ring-1 ring-inset ring-zinc-600',
            }
    }
}

/** A link's state from its fields. */
export function linkState(share: {
    isActive: boolean
    expiresAt: number | null
}): 'active' | 'off' | 'expired' {
    if (share.expiresAt !== null && Date.now() > share.expiresAt) return 'expired'
    return share.isActive ? 'active' : 'off'
}

/** "Mar 4, 2026", or "Never" for a link without an end date. */
export function formatShareDate(timestamp: number | null): string {
    if (!timestamp) return 'Never'
    return new Date(timestamp).toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
    })
}
