'use client'

import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { ClockIcon, EyeIcon, FilmIcon, LinkIcon, XMarkIcon } from '@heroicons/react/24/outline'

import BodyPortal from '@/components/common/BodyPortal'
import Link from '@/components/common/Link'
import { useFocusTrap } from '@/hooks/useFocusTrap'
import { useEscapeKey } from '@/hooks/useEscapeKey'
import { useToast } from '@/hooks/useToast'
import { authenticatedFetch } from '@/lib/authenticatedFetch'
import type { ShareableLink, ShareStats } from '@/types/sharing'
import ShareModal from './ShareModal'
import {
    CLOSE_BUTTON,
    DIALOG_BACKDROP,
    DIALOG_PANEL,
    PRIMARY_BUTTON,
    SECONDARY_BUTTON,
    formatShareDate,
    linkState,
    statusPill,
} from './shareStyles'

interface ManageSharesModalProps {
    /** Whether modal is open */
    isOpen: boolean

    /** Callback when modal closes */
    onClose: () => void
}

/**
 * ManageSharesModal Component
 *
 * Lists all of the current user's share links with statistics. Each opens
 * ShareModal for that link. Links are made from a collection's own page.
 *
 * Auth is handled via the Auth.js session cookie (authenticatedFetch);
 * no bearer token is required.
 */
export default function ManageSharesModal({ isOpen, onClose }: ManageSharesModalProps) {
    const [shares, setShares] = useState<ShareableLink[]>([])
    const [stats, setStats] = useState<ShareStats | null>(null)
    const [isLoading, setIsLoading] = useState(false)
    const [selectedShare, setSelectedShare] = useState<ShareableLink | null>(null)

    const { showError } = useToast()

    const loadShares = useCallback(async () => {
        setIsLoading(true)
        try {
            const response = await authenticatedFetch('/api/shares/user')
            const data = await response.json()

            if (data.success) {
                setShares(data.shares || [])
                setStats(data.stats || null)
            } else {
                showError('Could not load your links', data.error)
            }
        } catch (error) {
            console.error('Error loading shares:', error)
            showError('Could not load your links', 'Please try again later')
        } finally {
            setIsLoading(false)
        }
    }, [showError])

    useEffect(() => {
        if (isOpen) loadShares()
    }, [isOpen, loadShares])

    const handleCloseShareModal = () => {
        setSelectedShare(null)
        // Reload shares to reflect any changes made in the sub-modal.
        loadShares()
    }

    // The link dialog opens on top and takes Escape first (hooks/useEscapeKey.ts)
    useEscapeKey(isOpen, onClose)

    const dialogRef = useRef<HTMLDivElement>(null)
    const titleId = useId()
    useFocusTrap(dialogRef, isOpen)

    if (!isOpen) return null

    // In the body, so the settings panel's backdrop filter cannot move or clip it
    // (components/common/BodyPortal.tsx); the link window portals itself and,
    // mounting later, sits above this one
    return (
        <>
            <BodyPortal>
                <div className={DIALOG_BACKDROP}>
                    <div aria-hidden className="absolute inset-0" onClick={onClose} />
                    <div
                        ref={dialogRef}
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby={titleId}
                        tabIndex={-1}
                        className={`${DIALOG_PANEL} max-w-3xl`}
                    >
                        {/* Header */}
                        <div className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-zinc-800 bg-zinc-900 p-5 sm:p-6">
                            <div className="flex min-w-0 items-center gap-3">
                                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-500/15">
                                    <LinkIcon aria-hidden className="h-5 w-5 text-brand-400" />
                                </span>
                                <div className="min-w-0">
                                    <h2 id={titleId} className="text-xl font-bold text-white">
                                        Manage Shares
                                    </h2>
                                    <p className="text-sm text-gray-400">
                                        Your collections&apos; share links
                                    </p>
                                </div>
                            </div>
                            <button
                                type="button"
                                onClick={onClose}
                                className={CLOSE_BUTTON}
                                aria-label="Close modal"
                            >
                                <XMarkIcon aria-hidden className="h-6 w-6" />
                            </button>
                        </div>

                        <div className="space-y-6 p-5 sm:p-6">
                            {/* Statistics */}
                            {stats && shares.length > 0 && (
                                <dl className="grid grid-cols-3 gap-2 text-center sm:gap-3">
                                    {[
                                        ['Links', stats.totalShares],
                                        ['Active', stats.activeShares],
                                        ['Views', stats.totalViews],
                                    ].map(([label, value]) => (
                                        <div
                                            key={label}
                                            className="rounded-lg border border-zinc-800 bg-zinc-950/60 px-2 py-3"
                                        >
                                            <dt className="text-xs text-gray-400">{label}</dt>
                                            <dd className="mt-1 text-xl font-bold text-white">
                                                {value}
                                            </dd>
                                        </div>
                                    ))}
                                </dl>
                            )}

                            {isLoading && shares.length === 0 ? (
                                <div
                                    role="status"
                                    className="flex items-center justify-center gap-3 py-12 text-gray-400"
                                >
                                    <span
                                        aria-hidden
                                        className="h-5 w-5 animate-spin rounded-full border-2 border-brand-500 border-t-transparent"
                                    />
                                    Loading your links...
                                </div>
                            ) : shares.length === 0 ? (
                                <div className="rounded-lg border border-zinc-800 bg-zinc-950/60 px-6 py-10 text-center">
                                    <LinkIcon
                                        aria-hidden
                                        className="mx-auto mb-4 h-10 w-10 text-gray-600"
                                    />
                                    <p className="mb-2 font-semibold text-white">
                                        No share links yet
                                    </p>
                                    <p className="mx-auto mb-6 max-w-sm text-sm text-gray-400">
                                        To share a collection, open it and choose Share. A
                                        collection can be shared once it has saved titles.
                                    </p>
                                    <Link
                                        href="/collections"
                                        onClick={onClose}
                                        className={`${PRIMARY_BUTTON} px-5 py-2.5 text-sm`}
                                    >
                                        Go to Collections
                                    </Link>
                                </div>
                            ) : (
                                <ul className="space-y-3">
                                    {shares.map((share) => {
                                        const pill = statusPill(linkState(share))
                                        return (
                                            <li
                                                key={share.id}
                                                className="flex flex-col gap-3 rounded-lg border border-zinc-800 bg-zinc-950/60 p-4 sm:flex-row sm:items-center sm:justify-between"
                                            >
                                                <div className="min-w-0">
                                                    <div className="mb-2 flex flex-wrap items-center gap-2">
                                                        <h3
                                                            id={`share-${share.id}-name`}
                                                            className="min-w-0 break-words font-semibold text-white"
                                                        >
                                                            {share.collectionName}
                                                        </h3>
                                                        <span
                                                            className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${pill.className}`}
                                                        >
                                                            {pill.label}
                                                        </span>
                                                    </div>
                                                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-gray-400">
                                                        <span className="flex items-center gap-1">
                                                            <FilmIcon
                                                                aria-hidden
                                                                className="h-4 w-4"
                                                            />
                                                            {share.itemCount}{' '}
                                                            {share.itemCount === 1
                                                                ? 'title'
                                                                : 'titles'}
                                                        </span>
                                                        <span className="flex items-center gap-1">
                                                            <EyeIcon
                                                                aria-hidden
                                                                className="h-4 w-4"
                                                            />
                                                            {share.viewCount}{' '}
                                                            {share.viewCount === 1
                                                                ? 'view'
                                                                : 'views'}
                                                        </span>
                                                        <span className="flex items-center gap-1">
                                                            <ClockIcon
                                                                aria-hidden
                                                                className="h-4 w-4"
                                                            />
                                                            Ends {formatShareDate(share.expiresAt)}
                                                        </span>
                                                    </div>
                                                    <p className="mt-1 text-xs text-gray-500">
                                                        Made {formatShareDate(share.createdAt)}
                                                    </p>
                                                </div>

                                                <button
                                                    type="button"
                                                    onClick={() => setSelectedShare(share)}
                                                    aria-describedby={`share-${share.id}-name`}
                                                    className={`${SECONDARY_BUTTON} shrink-0`}
                                                >
                                                    Manage
                                                </button>
                                            </li>
                                        )
                                    })}
                                </ul>
                            )}
                        </div>
                    </div>
                </div>
            </BodyPortal>

            {/* ShareModal for one link */}
            {selectedShare && (
                <ShareModal
                    isOpen
                    onClose={handleCloseShareModal}
                    collectionId={selectedShare.collectionId}
                    collectionName={selectedShare.collectionName}
                    share={selectedShare}
                />
            )}
        </>
    )
}
