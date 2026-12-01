'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'

import Link from '@/components/common/Link'

import { adminPost, ConfirmDialog, useReauthDialog } from '@/components/admin/AdminDialogs'
import { DataTable, type FilterGroup } from '@/components/admin/shell/DataTable'
import { BUTTON, CARD } from '@/components/admin/shell/ui'
import { formatDate } from '@/lib/admin/format'

export type RankingRow = {
    id: string
    title: string
    owner: string
    isPublic: boolean
    itemCount: number
    likes: number
    views: number
    createdAt: number
}

export type ReportRow = {
    id: string
    contentId: string
    contentType: string
    reason: string
    details: string | null
    reporterName: string | null
    /** `pending`, `dismissed` or `removed`. */
    status: string
    createdAt: number
    reviewedAt: number | null
    /** A short quote of the reported item, null once it is deleted. */
    itemExcerpt: string | null
    itemGone: boolean
    href: string | null
}

const STATUS_LABEL: Record<string, string> = {
    pending: 'Open',
    dismissed: 'Dismissed',
    removed: 'Content removed',
}

/** Dismiss, or remove the reported item after a confirm step (the admin's guard rails). */
function ReportActions({ report }: { report: ReportRow }) {
    const router = useRouter()
    const [busy, setBusy] = useState(false)
    const [confirming, setConfirming] = useState(false)
    const [error, setError] = useState<string | null>(null)
    const { needReauth, dialog: reauthDialog } = useReauthDialog()

    const run = async (action: 'dismiss' | 'remove') => {
        setBusy(true)
        setError(null)
        const result = await adminPost(`/api/admin/reports/${report.id}/${action}`, {})
        setBusy(false)
        setConfirming(false)
        if (result.ok) {
            router.refresh()
        } else if (result.reauth) {
            needReauth()
        } else {
            setError(result.error)
            // Someone else may have reviewed it already: show the current state.
            router.refresh()
        }
    }

    if (report.status !== 'pending') {
        return (
            <p className="text-[13px] text-gray-400">
                {STATUS_LABEL[report.status] ?? report.status}
                {report.reviewedAt ? ` · ${formatDate(report.reviewedAt)}` : ''}
            </p>
        )
    }

    const noun = report.contentType === 'thread' ? 'thread and all its replies' : report.contentType
    return (
        <div className="flex flex-col items-start gap-1.5">
            {/* Stacked on a phone, where the column is too narrow for both side by side */}
            <div className="flex flex-col gap-2 whitespace-nowrap sm:flex-row sm:flex-wrap">
                <button
                    type="button"
                    onClick={() => run('dismiss')}
                    disabled={busy}
                    aria-label={`Dismiss this ${report.contentType} report`}
                    className={BUTTON.secondary}
                >
                    Dismiss
                </button>
                {!report.itemGone && (
                    <button
                        type="button"
                        onClick={() => setConfirming(true)}
                        disabled={busy}
                        aria-label={`Remove the reported ${report.contentType}`}
                        className={BUTTON.danger}
                    >
                        Remove content
                    </button>
                )}
            </div>
            {error && (
                <p role="alert" className="text-[13px] text-red-300">
                    {error}
                </p>
            )}
            {confirming && (
                <ConfirmDialog
                    title={`Remove this ${report.contentType}?`}
                    confirmLabel="Remove content"
                    danger
                    busy={busy}
                    onConfirm={() => run('remove')}
                    onCancel={() => setConfirming(false)}
                >
                    <p>
                        This deletes the reported {noun} for good, with its likes and votes, and
                        closes every open report on it.
                    </p>
                    {report.itemExcerpt && (
                        <p className="break-words rounded-lg bg-white/5 px-3 py-2 text-gray-200">
                            {report.itemExcerpt}
                        </p>
                    )}
                    <p className="text-gray-400">Reported as {report.reason}. Nobody is emailed.</p>
                </ConfirmDialog>
            )}
            {reauthDialog}
        </div>
    )
}

const RANKING_FILTERS: FilterGroup<RankingRow>[] = [
    {
        id: 'visibility',
        label: 'Visibility',
        options: [
            { id: 'all', label: 'All', test: () => true },
            { id: 'public', label: 'Public', test: (r) => r.isPublic },
            { id: 'private', label: 'Private', test: (r) => !r.isPublic },
        ],
    },
]

const REPORT_FILTERS: FilterGroup<ReportRow>[] = [
    {
        id: 'status',
        label: 'Status',
        options: [
            { id: 'pending', label: 'Open', test: (r) => r.status === 'pending' },
            { id: 'all', label: 'All', test: () => true },
        ],
    },
]

export function ContentTables({
    rankings,
    reports,
}: {
    rankings: RankingRow[]
    reports: ReportRow[]
}) {
    return (
        <div className="grid gap-3 xl:grid-cols-[3fr_2fr]">
            <section className={`${CARD} min-w-0 p-4 sm:p-5`}>
                <h2 className="mb-3 text-sm font-semibold text-white">Rankings</h2>
                <DataTable
                    label="Rankings"
                    rows={rankings}
                    rowKey={(r) => r.id}
                    pageSize={10}
                    empty="No rankings yet."
                    filters={RANKING_FILTERS}
                    search={{
                        placeholder: 'Search by title or owner',
                        text: (r) => `${r.title} ${r.owner}`,
                    }}
                    columns={[
                        {
                            key: 'title',
                            header: 'Ranking',
                            cell: (r) => (
                                <div className="min-w-0">
                                    {r.isPublic ? (
                                        <Link
                                            href={`/rankings/${r.id}`}
                                            className="text-white hover:text-brand-300"
                                        >
                                            {r.title}
                                        </Link>
                                    ) : (
                                        <span className="text-white">{r.title}</span>
                                    )}
                                    <p className="text-[13px] text-gray-500">
                                        {r.owner} · {r.itemCount} titles
                                        {r.isPublic ? '' : ' · private'}
                                    </p>
                                </div>
                            ),
                        },
                        {
                            key: 'likes',
                            header: 'Likes',
                            hideOnPhone: true,
                            className: 'text-right tabular-nums',
                            cell: (r) => r.likes,
                        },
                        {
                            key: 'views',
                            header: 'Views',
                            hideOnPhone: true,
                            className: 'text-right tabular-nums',
                            cell: (r) => r.views,
                        },
                        {
                            key: 'made',
                            header: 'Made',
                            className: 'whitespace-nowrap',
                            cell: (r) => formatDate(r.createdAt),
                        },
                    ]}
                />
            </section>
            <section className={`${CARD} min-w-0 p-4 sm:p-5`}>
                <h2 className="mb-3 text-sm font-semibold text-white">Reports</h2>
                <DataTable
                    label="Content reports"
                    rows={reports}
                    rowKey={(r) => r.id}
                    pageSize={10}
                    empty="Nobody has reported anything."
                    filters={REPORT_FILTERS}
                    columns={[
                        {
                            key: 'what',
                            header: 'Report',
                            cell: (r) => (
                                <div className="min-w-0">
                                    <p className="text-white">
                                        {r.href ? (
                                            <Link href={r.href} className="hover:text-brand-300">
                                                {r.contentType}
                                            </Link>
                                        ) : (
                                            r.contentType
                                        )}
                                        <span className="text-gray-400">: {r.reason}</span>
                                    </p>
                                    {r.itemGone ? (
                                        <p className="text-[13px] text-gray-500">
                                            The {r.contentType} was deleted.
                                        </p>
                                    ) : (
                                        r.itemExcerpt && (
                                            <p className="text-[13px] break-words text-gray-400">
                                                &ldquo;{r.itemExcerpt}&rdquo;
                                            </p>
                                        )
                                    )}
                                    {r.details && (
                                        <p className="text-[13px] break-words text-gray-500">
                                            {r.details}
                                        </p>
                                    )}
                                    <p className="text-[13px] text-gray-500">
                                        Reported by {r.reporterName ?? 'a user'}
                                        <span className="sm:hidden">
                                            {' '}
                                            · {formatDate(r.createdAt)}
                                        </span>
                                    </p>
                                </div>
                            ),
                        },
                        {
                            key: 'when',
                            header: 'When',
                            hideOnPhone: true,
                            className: 'whitespace-nowrap',
                            cell: (r) => formatDate(r.createdAt),
                        },
                        {
                            key: 'actions',
                            header: 'Status',
                            cell: (r) => <ReportActions report={r} />,
                        },
                    ]}
                />
            </section>
        </div>
    )
}
