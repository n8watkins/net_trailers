'use client'

import { useCallback, useEffect, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import { LinkIcon, RectangleStackIcon } from '@heroicons/react/24/solid'
import { CheckIcon, PlusIcon, UserIcon } from '@heroicons/react/24/outline'

import SubPageLayout from '../../../components/layout/SubPageLayout'
import PageHeader from '../../../components/layout/PageHeader'
import PageEmptyState, { emptyStateActionClass } from '../../../components/layout/PageEmptyState'
import PageLoader from '../../../components/common/PageLoader'
import ContentCard from '../../../components/common/ContentCard'
import ContentGrid from '../../../components/common/ContentGrid'
import Link from '../../../components/common/Link'
import { useToast } from '../../../hooks/useToast'
import { authenticatedFetch } from '../../../lib/authenticatedFetch'
import { useAuthStore } from '../../../stores/authStore'
import { useModalStore } from '../../../stores/modalStore'
import { useSessionStore } from '../../../stores/sessionStore'
import { COLLECTION_CONSTRAINTS, type UserList } from '../../../types/collections'
import { SHARE_CONSTRAINTS, type SharedCollectionData } from '../../../types/sharing'
import type { Content } from '../../../typings'

/** The header's action button: the same pill as "New collection" on Collections. */
const ACTION_BUTTON =
    'inline-flex h-9 items-center gap-2 rounded-full bg-brand-500 px-4 text-sm font-semibold text-white transition-colors hover:bg-brand-400 disabled:cursor-not-allowed disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-300 focus-visible:ring-offset-2 focus-visible:ring-offset-black'

type LoadState =
    | { kind: 'loading' }
    | { kind: 'missing' }
    | { kind: 'error' }
    | { kind: 'ready'; data: SharedCollectionData }

function titlesLabel(count: number): string {
    return `${count} ${count === 1 ? 'title' : 'titles'}`
}

/** "(Copy)" added without going past the longest name a collection may have. */
function copyName(name: string): string {
    const suffix = ' (Copy)'
    return `${name.slice(0, COLLECTION_CONSTRAINTS.MAX_NAME_LENGTH - suffix.length)}${suffix}`
}

/**
 * SharedCollectionViewPage
 *
 * Public page for a collection shared by link. Anyone with the link sees it,
 * signed in or not. The API returns the titles saved in the link (card fields
 * only, Child Safety Mode applied for this visitor) in one request.
 *
 * "Save to My Collections" copies those titles into the signed-in visitor's
 * account through /api/collections/duplicate when the owner allows copies.
 */
export default function SharedCollectionViewPage() {
    const params = useParams()
    const router = useRouter()
    const shareId = (params?.shareId as string) ?? ''

    const [state, setState] = useState<LoadState>({ kind: 'loading' })
    const [isSaving, setIsSaving] = useState(false)
    const [savedId, setSavedId] = useState<string | null>(null)

    const { showSuccess, showError } = useToast()
    const sessionType = useSessionStore((s) => s.sessionType)
    const openAuthModal = useModalStore((s) => s.openAuthModal)
    const isSignedIn = sessionType === 'authenticated'

    const load = useCallback(async () => {
        setState({ kind: 'loading' })
        try {
            const response = await fetch(`/api/shares/${encodeURIComponent(shareId)}`)
            if (response.status === 404) {
                setState({ kind: 'missing' })
                return
            }
            const body = await response.json()
            if (!response.ok || !body.success) {
                setState({ kind: 'error' })
                return
            }
            setState({ kind: 'ready', data: body.data as SharedCollectionData })

            // Count the view (POST, same origin only); never blocks the page.
            fetch(`/api/shares/${encodeURIComponent(shareId)}`, { method: 'POST' }).catch(
                () => undefined
            )
        } catch {
            setState({ kind: 'error' })
        }
    }, [shareId])

    useEffect(() => {
        load()
    }, [load])

    const handleSave = async () => {
        if (state.kind !== 'ready') return
        if (!isSignedIn) {
            openAuthModal('signin')
            return
        }
        const { share, titles } = state.data
        setIsSaving(true)
        try {
            const response = await authenticatedFetch('/api/collections/duplicate', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ name: copyName(share.collectionName), items: titles }),
            })
            const body = await response.json().catch(() => ({}))
            if (!response.ok || !body.success) {
                showError('Could not save the collection', body.error || 'Please try again.')
                return
            }
            const collection = body.collection as UserList
            // The server saved it; add it to this page's copy of the account so a
            // later save from this tab keeps it, and its page can open straight away.
            useAuthStore.setState((s) => ({
                userCreatedWatchlists: [
                    ...s.userCreatedWatchlists.filter((list) => list.id !== collection.id),
                    collection,
                ],
            }))
            setSavedId(collection.id)
            showSuccess('Saved to your collections', `"${collection.name}" is in Collections`)
        } catch {
            showError('Could not save the collection', 'Please check your connection.')
        } finally {
            setIsSaving(false)
        }
    }

    if (state.kind === 'loading') {
        return (
            <SubPageLayout>
                <div className="py-16">
                    <PageLoader inline message="Loading shared collection..." />
                </div>
            </SubPageLayout>
        )
    }

    if (state.kind !== 'ready') {
        const missing = state.kind === 'missing'
        return (
            <SubPageLayout>
                <PageEmptyState
                    icon={<LinkIcon />}
                    title={missing ? 'This link does not work' : 'Could not load this collection'}
                    description={
                        missing
                            ? 'The owner may have turned it off or deleted it, or it has expired.'
                            : 'Something went wrong on our side. Please try again.'
                    }
                    action={
                        missing ? (
                            <Link href="/" className={emptyStateActionClass}>
                                Go to Home
                            </Link>
                        ) : (
                            <button type="button" onClick={load} className={emptyStateActionClass}>
                                Try again
                            </button>
                        )
                    }
                />
            </SubPageLayout>
        )
    }

    const { share, titles, ownerName, canDuplicate } = state.data
    const shownCap = Math.min(share.itemCount, SHARE_CONSTRAINTS.MAX_SHARED_TITLES)
    const hiddenByChildSafety = Math.max(0, shownCap - titles.length)
    const isTruncated = share.itemCount > SHARE_CONSTRAINTS.MAX_SHARED_TITLES

    const saveAction =
        canDuplicate && titles.length > 0 ? (
            savedId ? (
                <button
                    type="button"
                    onClick={() => router.push(`/collections/${savedId}`)}
                    className={ACTION_BUTTON}
                >
                    <CheckIcon aria-hidden className="h-4 w-4" />
                    Open my copy
                </button>
            ) : (
                <button
                    type="button"
                    onClick={handleSave}
                    disabled={isSaving || sessionType === 'initializing'}
                    className={ACTION_BUTTON}
                >
                    {isSaving ? (
                        <span
                            aria-hidden
                            className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent"
                        />
                    ) : (
                        <PlusIcon aria-hidden className="h-4 w-4" />
                    )}
                    {isSignedIn ? 'Save to My Collections' : 'Sign in to save a copy'}
                </button>
            )
        ) : undefined

    return (
        <SubPageLayout hideHeader>
            <div className="space-y-6">
                <PageHeader
                    title={share.collectionName}
                    icon={<RectangleStackIcon />}
                    actions={saveAction}
                    titleLines={2}
                >
                    <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-gray-400">
                        <span className="inline-flex items-center gap-1.5 font-medium text-gray-300">
                            <LinkIcon aria-hidden className="h-4 w-4 text-brand-400" />
                            Shared collection
                        </span>
                        {ownerName && (
                            <span className="inline-flex min-w-0 items-center gap-1.5">
                                <UserIcon aria-hidden className="h-4 w-4 shrink-0" />
                                <span className="truncate">Shared by {ownerName}</span>
                            </span>
                        )}
                        <span>{titlesLabel(share.itemCount)}</span>
                    </p>
                </PageHeader>

                {(isTruncated || hiddenByChildSafety > 0) && titles.length > 0 && (
                    <p className="text-sm text-gray-400">
                        {isTruncated &&
                            `Showing the first ${SHARE_CONSTRAINTS.MAX_SHARED_TITLES} titles. `}
                        {hiddenByChildSafety > 0 &&
                            `Child Safety Mode hides ${titlesLabel(hiddenByChildSafety)}.`}
                    </p>
                )}

                {titles.length === 0 ? (
                    <PageEmptyState
                        icon={<RectangleStackIcon />}
                        title="No titles to show"
                        description={
                            hiddenByChildSafety > 0
                                ? 'Child Safety Mode hides every title in this collection.'
                                : 'This collection has no titles.'
                        }
                        action={
                            <Link href="/" className={emptyStateActionClass}>
                                Go to Home
                            </Link>
                        }
                    />
                ) : (
                    <ContentGrid>
                        {titles.map((title) => (
                            <ContentCard
                                key={`${title.media_type}-${title.id}`}
                                content={title as unknown as Content}
                                fluid
                            />
                        ))}
                    </ContentGrid>
                )}
            </div>
        </SubPageLayout>
    )
}
