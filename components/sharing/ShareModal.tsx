'use client'

import { useCallback, useEffect, useId, useRef, useState } from 'react'
import {
    ArrowPathIcon,
    ArrowTopRightOnSquareIcon,
    ClockIcon,
    EyeIcon,
    FilmIcon,
    LinkIcon,
    TrashIcon,
    XMarkIcon,
} from '@heroicons/react/24/outline'
import { CheckIcon, DocumentDuplicateIcon } from '@heroicons/react/24/solid'

import { useFocusTrap } from '@/hooks/useFocusTrap'
import { useEscapeKey } from '@/hooks/useEscapeKey'
import { useToast } from '@/hooks/useToast'
import { authenticatedFetch } from '@/lib/authenticatedFetch'
import BodyPortal from '@/components/common/BodyPortal'
import { DANGER_BUTTON_CLASS } from '@/components/common/DangerButton'
import Switch from '@/components/collections/Switch'
import {
    SHARE_EXPIRATION_DURATIONS,
    type ShareableLink,
    type ShareExpirationOption,
} from '@/types/sharing'
import {
    CLOSE_BUTTON,
    DIALOG_BACKDROP,
    DIALOG_PANEL,
    FOCUS_RING,
    PRIMARY_BUTTON,
    SECONDARY_BUTTON,
    formatShareDate,
    linkState,
    statusPill,
} from './shareStyles'

interface ShareModalProps {
    /** Whether modal is open */
    isOpen: boolean

    /** Callback when modal closes */
    onClose: () => void

    /** Collection to share */
    collectionId: string

    /** Collection name */
    collectionName: string

    /**
     * A specific link to manage (from Manage Shares). Without it the dialog
     * looks up the collection's active link, else its newest one, else shows
     * the form to make one.
     */
    share?: ShareableLink

    /** Saved titles the link will show, for the explanation (collection page) */
    titleCount?: number

    /** The collection also finds titles live by genre, which a link does not show */
    hasLiveTitles?: boolean
}

const EXPIRATION_LABELS: Record<ShareExpirationOption, string> = {
    never: 'Never',
    '7days': 'After 7 days',
    '30days': 'After 30 days',
    '90days': 'After 90 days',
}

function plural(count: number, word: string): string {
    return `${count} ${word}${count === 1 ? '' : 's'}`
}

/**
 * ShareModal Component
 *
 * Makes and manages a collection's share link: create it, copy it, open it,
 * update its titles to the collection's current ones, switch it off and on,
 * and delete it.
 *
 * Auth is handled via the Auth.js session cookie (authenticatedFetch);
 * no bearer token is required.
 */
export default function ShareModal({
    isOpen,
    onClose,
    collectionId,
    collectionName,
    share,
    titleCount,
    hasLiveTitles = false,
}: ShareModalProps) {
    const [isLoadingExisting, setIsLoadingExisting] = useState(false)
    const [isBusy, setIsBusy] = useState(false)
    const [shareLink, setShareLink] = useState<ShareableLink | null>(null)
    const [expiresIn, setExpiresIn] = useState<ShareExpirationOption>('never')
    const [showOwnerName, setShowOwnerName] = useState(true)
    const [allowDuplicates, setAllowDuplicates] = useState(true)
    const [copied, setCopied] = useState(false)
    const [confirmingDelete, setConfirmingDelete] = useState(false)

    const { showSuccess, showError } = useToast()
    const dialogRef = useRef<HTMLDivElement>(null)
    const urlInputRef = useRef<HTMLInputElement>(null)
    const copiedTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
    const titleId = useId()
    const descriptionId = useId()
    const expiryId = useId()

    const loadExistingShare = useCallback(async () => {
        setIsLoadingExisting(true)
        try {
            const response = await authenticatedFetch('/api/shares/user')
            if (!response.ok) return
            const data = await response.json()
            if (!data.success || !Array.isArray(data.shares)) return
            const all = (data.shares as ShareableLink[]).filter(
                (s) => s.collectionId === collectionId
            )
            // Newest first (the API's order): the active link, else the newest
            setShareLink(all.find((s) => s.isActive) ?? all[0] ?? null)
        } catch (error) {
            console.error('Error loading existing share:', error)
        } finally {
            setIsLoadingExisting(false)
        }
    }, [collectionId])

    useEffect(() => {
        if (!isOpen) return
        setConfirmingDelete(false)
        setCopied(false)
        if (share) {
            setShareLink(share)
            return
        }
        setShareLink(null)
        loadExistingShare()
    }, [isOpen, share, loadExistingShare])

    useEffect(
        () => () => {
            if (copiedTimer.current) clearTimeout(copiedTimer.current)
        },
        []
    )

    useEscapeKey(isOpen, onClose)
    useFocusTrap(dialogRef, isOpen)

    const shareUrlFor = (link: ShareableLink) =>
        typeof window === 'undefined' ? '' : `${window.location.origin}/shared/${link.id}`

    /** POST/PATCH/DELETE a share route; the parsed body when it succeeded, else null (toast shown). */
    const send = async (
        url: string,
        init: RequestInit,
        failure: string
    ): Promise<Record<string, unknown> | null> => {
        setIsBusy(true)
        try {
            const response = await authenticatedFetch(url, {
                ...init,
                headers: init.body ? { 'Content-Type': 'application/json' } : undefined,
            })
            const data = await response.json().catch(() => ({}))
            if (response.ok && data.success) return data
            showError(failure, data.error || 'Please try again.')
            return null
        } catch (error) {
            console.error(failure, error)
            showError(failure, 'Please check your connection and try again.')
            return null
        } finally {
            setIsBusy(false)
        }
    }

    const handleCreateShare = async () => {
        const data = await send(
            '/api/shares/create',
            {
                method: 'POST',
                body: JSON.stringify({
                    collectionId,
                    expiresIn,
                    settings: { showOwnerName },
                    allowDuplicates,
                }),
            },
            'Could not create the link'
        )
        if (!data) return
        setShareLink(data.share as ShareableLink)
        showSuccess('Link created', 'Copy it and send it to anyone')
    }

    const handleCopyLink = async () => {
        if (!shareLink) return
        try {
            await navigator.clipboard.writeText(shareUrlFor(shareLink))
            setCopied(true)
            if (copiedTimer.current) clearTimeout(copiedTimer.current)
            copiedTimer.current = setTimeout(() => setCopied(false), 2000)
        } catch {
            urlInputRef.current?.select()
            showError('Could not copy', 'The link is selected: copy it from the box')
        }
    }

    const handleToggleActive = async () => {
        if (!shareLink) return
        const next = !shareLink.isActive
        const data = await send(
            `/api/shares/${shareLink.id}/toggle`,
            { method: 'PATCH', body: JSON.stringify({ isActive: next }) },
            next ? 'Could not turn the link on' : 'Could not turn the link off'
        )
        if (!data) return
        setShareLink({ ...shareLink, isActive: next })
        showSuccess(
            next ? 'Link turned on' : 'Link turned off',
            next ? 'Anyone with the link can see the collection' : 'The link shows nothing now'
        )
    }

    const handleRefresh = async () => {
        if (!shareLink) return
        const data = await send(
            `/api/shares/${shareLink.id}/refresh`,
            { method: 'POST' },
            'Could not update the link'
        )
        if (!data) return
        const updated = data.share as ShareableLink
        setShareLink(updated)
        showSuccess('Link updated', `It shows ${plural(updated.itemCount, 'title')} now`)
    }

    const handleDeleteShare = async () => {
        if (!shareLink) return
        const data = await send(
            `/api/shares/${shareLink.id}`,
            { method: 'DELETE' },
            'Could not delete the link'
        )
        if (!data) return
        setConfirmingDelete(false)
        showSuccess('Link deleted', 'The address no longer opens anything')
        // From Manage Shares the dialog was about this link only
        if (share) onClose()
        else setShareLink(null)
    }

    if (!isOpen) return null

    const state = shareLink ? linkState(shareLink) : null
    const pill = state ? statusPill(state) : null

    // In the body, so an ancestor with a backdrop filter (the settings panel)
    // cannot move or clip it (components/common/BodyPortal.tsx)
    return (
        <BodyPortal>
            <div className={DIALOG_BACKDROP}>
                <div aria-hidden className="absolute inset-0" onClick={onClose} />
                <div
                    ref={dialogRef}
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby={titleId}
                    aria-describedby={descriptionId}
                    tabIndex={-1}
                    className={`${DIALOG_PANEL} max-w-lg`}
                >
                    {/* Header */}
                    <div className="flex items-start justify-between gap-4 border-b border-zinc-800 p-5 sm:p-6">
                        <div className="flex min-w-0 items-center gap-3">
                            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-500/15">
                                <LinkIcon aria-hidden className="h-5 w-5 text-brand-400" />
                            </span>
                            <div className="min-w-0">
                                <h2 id={titleId} className="text-xl font-bold text-white">
                                    Share collection
                                </h2>
                                <p className="truncate text-sm text-gray-400">{collectionName}</p>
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
                        {isLoadingExisting ? (
                            <div
                                role="status"
                                className="flex items-center justify-center gap-3 py-10 text-gray-400"
                            >
                                <span
                                    aria-hidden
                                    className="h-5 w-5 animate-spin rounded-full border-2 border-brand-500 border-t-transparent"
                                />
                                <span id={descriptionId}>Checking for a link...</span>
                            </div>
                        ) : shareLink && pill ? (
                            <>
                                <p id={descriptionId} className="text-sm text-gray-400">
                                    {state === 'active'
                                        ? 'Anyone with this link can see the collection, without an account.'
                                        : state === 'expired'
                                          ? 'This link has expired and shows nothing. Delete it and make a new one to share again.'
                                          : 'This link is off and shows nothing until you turn it on.'}
                                </p>

                                {/* The link */}
                                <div>
                                    <div className="mb-2 flex items-center justify-between gap-3">
                                        <label
                                            htmlFor={`${titleId}-url`}
                                            className="text-sm font-semibold text-white"
                                        >
                                            Link
                                        </label>
                                        <span
                                            className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${pill.className}`}
                                        >
                                            {pill.label}
                                        </span>
                                    </div>
                                    <div className="flex gap-2">
                                        <input
                                            id={`${titleId}-url`}
                                            ref={urlInputRef}
                                            type="text"
                                            value={shareUrlFor(shareLink)}
                                            readOnly
                                            onFocus={(e) => e.currentTarget.select()}
                                            className={`min-w-0 flex-1 rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-2.5 text-sm text-white ${FOCUS_RING}`}
                                        />
                                        <button
                                            type="button"
                                            onClick={handleCopyLink}
                                            className={`${PRIMARY_BUTTON} shrink-0 px-4 py-2.5 text-sm`}
                                        >
                                            {copied ? (
                                                <CheckIcon aria-hidden className="h-4 w-4" />
                                            ) : (
                                                <DocumentDuplicateIcon
                                                    aria-hidden
                                                    className="h-4 w-4"
                                                />
                                            )}
                                            <span aria-live="polite">
                                                {copied ? 'Copied' : 'Copy'}
                                            </span>
                                        </button>
                                    </div>
                                </div>

                                {/* Facts */}
                                <dl className="grid grid-cols-3 gap-2 text-center sm:gap-3">
                                    <div className="rounded-lg border border-zinc-800 bg-zinc-950/60 px-2 py-3">
                                        <dt className="flex items-center justify-center gap-1 text-xs text-gray-400">
                                            <FilmIcon aria-hidden className="h-4 w-4" />
                                            Titles
                                        </dt>
                                        <dd className="mt-1 text-lg font-bold text-white">
                                            {shareLink.itemCount}
                                        </dd>
                                    </div>
                                    <div className="rounded-lg border border-zinc-800 bg-zinc-950/60 px-2 py-3">
                                        <dt className="flex items-center justify-center gap-1 text-xs text-gray-400">
                                            <EyeIcon aria-hidden className="h-4 w-4" />
                                            Views
                                        </dt>
                                        <dd className="mt-1 text-lg font-bold text-white">
                                            {shareLink.viewCount}
                                        </dd>
                                    </div>
                                    <div className="rounded-lg border border-zinc-800 bg-zinc-950/60 px-2 py-3">
                                        <dt className="flex items-center justify-center gap-1 text-xs text-gray-400">
                                            <ClockIcon aria-hidden className="h-4 w-4" />
                                            Ends
                                        </dt>
                                        <dd className="mt-1 text-sm font-semibold leading-7 text-white">
                                            {formatShareDate(shareLink.expiresAt)}
                                        </dd>
                                    </div>
                                </dl>

                                {/* Actions */}
                                {state !== 'expired' && (
                                    <div className="flex flex-col gap-2 sm:flex-row sm:[&>*]:flex-1 [&>*]:whitespace-nowrap">
                                        {state === 'active' && (
                                            <a
                                                href={`/shared/${shareLink.id}`}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className={SECONDARY_BUTTON}
                                            >
                                                <ArrowTopRightOnSquareIcon
                                                    aria-hidden
                                                    className="h-4 w-4"
                                                />
                                                Open link
                                            </a>
                                        )}
                                        <button
                                            type="button"
                                            onClick={handleRefresh}
                                            disabled={isBusy}
                                            className={SECONDARY_BUTTON}
                                        >
                                            <ArrowPathIcon aria-hidden className="h-4 w-4" />
                                            Update titles
                                        </button>
                                        <button
                                            type="button"
                                            onClick={handleToggleActive}
                                            disabled={isBusy}
                                            className={SECONDARY_BUTTON}
                                        >
                                            {shareLink.isActive ? 'Turn link off' : 'Turn link on'}
                                        </button>
                                    </div>
                                )}
                                {state !== 'expired' && (
                                    <p className="-mt-3 text-xs text-gray-500">
                                        The link shows the titles saved when it was made or last
                                        updated. Update titles to show the collection as it is now.
                                    </p>
                                )}

                                {/* Delete, with an inline confirmation */}
                                <div className="border-t border-zinc-800 pt-5">
                                    {confirmingDelete ? (
                                        <div
                                            role="group"
                                            aria-label="Confirm delete"
                                            className="space-y-3"
                                        >
                                            <p className="text-sm text-gray-300">
                                                Delete this link? Anyone who has it will get
                                                &quot;not found&quot;. This cannot be undone.
                                            </p>
                                            <div className="flex gap-2">
                                                <button
                                                    type="button"
                                                    autoFocus
                                                    onClick={() => setConfirmingDelete(false)}
                                                    className={`${SECONDARY_BUTTON} flex-1`}
                                                >
                                                    Keep link
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={handleDeleteShare}
                                                    disabled={isBusy}
                                                    className={`${DANGER_BUTTON_CLASS} flex-1 px-4 py-2.5 text-sm`}
                                                >
                                                    <TrashIcon aria-hidden className="h-4 w-4" />
                                                    Delete link
                                                </button>
                                            </div>
                                        </div>
                                    ) : (
                                        <button
                                            type="button"
                                            onClick={() => setConfirmingDelete(true)}
                                            className={`${DANGER_BUTTON_CLASS} w-full px-4 py-2.5 text-sm`}
                                        >
                                            <TrashIcon aria-hidden className="h-4 w-4" />
                                            Delete link
                                        </button>
                                    )}
                                </div>
                            </>
                        ) : (
                            <>
                                <p id={descriptionId} className="text-sm leading-6 text-gray-300">
                                    Anyone with the link can see this collection&apos;s name and
                                    {titleCount !== undefined
                                        ? ` its ${plural(titleCount, 'saved title')}`
                                        : ' its saved titles'}{' '}
                                    as they are now, without an account.
                                    {hasLiveTitles &&
                                        ' Titles the collection finds by genre are not included.'}
                                </p>

                                <div>
                                    <label
                                        htmlFor={expiryId}
                                        className="mb-2 block text-sm font-semibold text-white"
                                    >
                                        Link stops working
                                    </label>
                                    <select
                                        id={expiryId}
                                        value={expiresIn}
                                        onChange={(e) =>
                                            setExpiresIn(e.target.value as ShareExpirationOption)
                                        }
                                        className={`w-full rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-2.5 text-white ${FOCUS_RING}`}
                                    >
                                        {(
                                            Object.keys(
                                                SHARE_EXPIRATION_DURATIONS
                                            ) as ShareExpirationOption[]
                                        ).map((option) => (
                                            <option key={option} value={option}>
                                                {EXPIRATION_LABELS[option]}
                                            </option>
                                        ))}
                                    </select>
                                </div>

                                <div className="space-y-4">
                                    <div className="flex items-center justify-between gap-4">
                                        <div>
                                            <p className="text-sm font-semibold text-white">
                                                Show my name
                                            </p>
                                            <p className="text-xs text-gray-400">
                                                Your profile&apos;s display name shows on the page
                                            </p>
                                        </div>
                                        <Switch
                                            checked={showOwnerName}
                                            onChange={setShowOwnerName}
                                            label="Show my name"
                                        />
                                    </div>
                                    <div className="flex items-center justify-between gap-4">
                                        <div>
                                            <p className="text-sm font-semibold text-white">
                                                Let people save a copy
                                            </p>
                                            <p className="text-xs text-gray-400">
                                                Signed-in visitors can add it to their collections
                                            </p>
                                        </div>
                                        <Switch
                                            checked={allowDuplicates}
                                            onChange={setAllowDuplicates}
                                            label="Let people save a copy"
                                        />
                                    </div>
                                </div>

                                <button
                                    type="button"
                                    onClick={handleCreateShare}
                                    disabled={isBusy || titleCount === 0}
                                    className={`${PRIMARY_BUTTON} w-full`}
                                >
                                    {isBusy ? (
                                        <>
                                            <span
                                                aria-hidden
                                                className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent"
                                            />
                                            Creating link...
                                        </>
                                    ) : (
                                        <>
                                            <LinkIcon aria-hidden className="h-5 w-5" />
                                            Create link
                                        </>
                                    )}
                                </button>
                            </>
                        )}
                    </div>
                </div>
            </div>
        </BodyPortal>
    )
}
