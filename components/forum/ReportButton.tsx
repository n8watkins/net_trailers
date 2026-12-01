/**
 * Report button
 *
 * A small, quiet flag icon button that opens ReportModal for a thread, a reply
 * or a poll. Shown only to a signed-in user and never on their own content.
 * Sending goes through forumStore.reportContent, the one client path to
 * POST /api/reports.
 */

'use client'

import { useState } from 'react'
import { FlagIcon } from '@heroicons/react/24/outline'
import { ReportModal } from '@/components/forum/ReportModal'
import { useAuthStatus } from '@/hooks/useAuthStatus'
import { useForumStore } from '@/stores/forumStore'
import { useSessionStore } from '@/stores/sessionStore'
import type { ReportContentType, ReportReason } from '@/types/forum'

interface ReportButtonProps {
    contentId: string
    contentType: ReportContentType
    /** The id of the user who wrote the item; their own items have no report button. */
    ownerId: string
    className?: string
}

export function ReportButton({ contentId, contentType, ownerId, className }: ReportButtonProps) {
    const { isAuthenticated } = useAuthStatus()
    const userId = useSessionStore((state) => state.getUserId)()
    const reportContent = useForumStore((state) => state.reportContent)
    const [open, setOpen] = useState(false)

    if (!isAuthenticated || !userId || userId === ownerId) return null

    const label = `Report this ${contentType}`

    return (
        <>
            <button
                type="button"
                onClick={() => setOpen(true)}
                aria-label={label}
                title={label}
                className={
                    className ??
                    'p-1.5 text-gray-500 hover:text-gray-200 hover:bg-white/10 rounded-lg transition-colors'
                }
            >
                <FlagIcon aria-hidden className="w-4 h-4" />
            </button>
            <ReportModal
                isOpen={open}
                onClose={() => setOpen(false)}
                contentType={contentType}
                onReport={(reason: ReportReason, details: string) =>
                    reportContent(contentId, contentType, reason, details)
                }
            />
        </>
    )
}
