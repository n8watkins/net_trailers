/**
 * Report Modal Component
 *
 * Allows signed-in users to report inappropriate content (threads, replies, polls).
 * The caller supplies `onReport`, which sends the report (see ReportButton).
 */

'use client'

import { useEffect, useId, useRef, useState } from 'react'
import { XMarkIcon, FlagIcon } from '@heroicons/react/24/outline'
import { ReportReason, ReportContentType } from '@/types/forum'
import { useEscapeKey } from '@/hooks/useEscapeKey'
import { useFocusTrap } from '@/hooks/useFocusTrap'
import { useToast } from '@/hooks/useToast'

interface ReportModalProps {
    isOpen: boolean
    onClose: () => void
    contentType: ReportContentType
    onReport: (reason: ReportReason, details: string) => Promise<void>
}

const REPORT_REASONS: { value: ReportReason; label: string; description: string }[] = [
    {
        value: 'spam',
        label: 'Spam',
        description: 'Repetitive, commercial, or off-topic content',
    },
    {
        value: 'harassment',
        label: 'Harassment',
        description: 'Bullying, threats, or targeted attacks',
    },
    {
        value: 'inappropriate',
        label: 'Inappropriate Content',
        description: 'Adult content, violence, or offensive material',
    },
    {
        value: 'misinformation',
        label: 'Misinformation',
        description: 'False or misleading information',
    },
    {
        value: 'off-topic',
        label: 'Off-Topic',
        description: "Content that doesn't belong in this category",
    },
    {
        value: 'other',
        label: 'Other',
        description: 'Other issues not listed above',
    },
]

export function ReportModal({ isOpen, onClose, contentType, onReport }: ReportModalProps) {
    const [selectedReason, setSelectedReason] = useState<ReportReason | null>(null)
    const [details, setDetails] = useState('')
    const [isSubmitting, setIsSubmitting] = useState(false)
    const [submitted, setSubmitted] = useState(false)
    const { showError } = useToast()

    const dialogRef = useRef<HTMLDivElement>(null)
    const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
    const titleId = useId()
    const reasonLegendId = useId()
    const detailsId = useId()

    const handleClose = () => {
        if (closeTimer.current) clearTimeout(closeTimer.current)
        setSelectedReason(null)
        setDetails('')
        setSubmitted(false)
        onClose()
    }

    useEffect(
        () => () => {
            if (closeTimer.current) clearTimeout(closeTimer.current)
        },
        []
    )

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!selectedReason || isSubmitting) return

        setIsSubmitting(true)
        try {
            await onReport(selectedReason, details)
            setSubmitted(true)
            closeTimer.current = setTimeout(handleClose, 2000)
        } catch (error) {
            console.error('Failed to submit report:', error)
            showError(
                'Could not send your report',
                error instanceof Error ? error.message : 'Please try again.'
            )
        } finally {
            setIsSubmitting(false)
        }
    }

    useEscapeKey(isOpen, handleClose)
    useFocusTrap(dialogRef, isOpen)

    if (!isOpen) return null

    return (
        <div className="fixed inset-0 z-modal flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
            <div
                ref={dialogRef}
                role="dialog"
                aria-modal="true"
                aria-labelledby={titleId}
                tabIndex={-1}
                className="relative bg-zinc-900 rounded-xl border border-zinc-800 shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto outline-none"
            >
                {/* Header */}
                <div className="flex items-center justify-between p-6 border-b border-zinc-800">
                    <div className="flex items-center gap-3">
                        <FlagIcon aria-hidden className="w-6 h-6 text-red-500" />
                        <h2 id={titleId} className="text-xl font-bold text-white">
                            Report {contentType}
                        </h2>
                    </div>
                    <button
                        type="button"
                        aria-label="Close"
                        onClick={handleClose}
                        className="p-2 hover:bg-zinc-800 rounded-lg transition-colors"
                    >
                        <XMarkIcon aria-hidden className="w-6 h-6 text-gray-400" />
                    </button>
                </div>

                {submitted ? (
                    <div role="status" className="p-8 text-center">
                        <div className="w-16 h-16 mx-auto mb-4 bg-green-500/10 rounded-full flex items-center justify-center">
                            <FlagIcon aria-hidden className="w-8 h-8 text-green-500" />
                        </div>
                        <h3 className="text-lg font-semibold text-white mb-2">Report Submitted</h3>
                        <p className="text-gray-400">
                            Thank you for helping keep our community safe. We&apos;ll review your
                            report shortly.
                        </p>
                    </div>
                ) : (
                    <form onSubmit={handleSubmit} className="p-6 space-y-6">
                        {/* Reason selection */}
                        <fieldset aria-labelledby={reasonLegendId}>
                            <legend
                                id={reasonLegendId}
                                className="block text-sm font-semibold text-white mb-3"
                            >
                                Why are you reporting this {contentType}? *
                            </legend>
                            <div className="space-y-2">
                                {REPORT_REASONS.map((reason) => (
                                    <button
                                        key={reason.value}
                                        type="button"
                                        aria-pressed={selectedReason === reason.value}
                                        onClick={() => setSelectedReason(reason.value)}
                                        className={`w-full p-4 rounded-lg border-2 text-left transition-all ${
                                            selectedReason === reason.value
                                                ? 'border-red-500 bg-red-500/10'
                                                : 'border-zinc-800 hover:border-zinc-700 hover:bg-zinc-800/50'
                                        }`}
                                    >
                                        <div className="font-semibold text-white mb-1">
                                            {reason.label}
                                        </div>
                                        <div className="text-sm text-gray-400">
                                            {reason.description}
                                        </div>
                                    </button>
                                ))}
                            </div>
                        </fieldset>

                        {/* Additional details */}
                        <div>
                            <label
                                htmlFor={detailsId}
                                className="block text-sm font-semibold text-white mb-2"
                            >
                                Additional details (optional)
                            </label>
                            <textarea
                                id={detailsId}
                                value={details}
                                onChange={(e) => setDetails(e.target.value)}
                                placeholder="Provide any additional context that might help us understand the issue..."
                                rows={4}
                                className="w-full px-4 py-3 bg-zinc-800 border border-zinc-700 rounded-lg text-white placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-red-500 focus:border-transparent resize-none"
                                maxLength={500}
                            />
                            <div className="mt-1 text-xs text-gray-500 text-right">
                                {details.length}/500
                            </div>
                        </div>

                        {/* Notice */}
                        <div className="bg-zinc-800/50 border border-zinc-700 rounded-lg p-4">
                            <p className="text-sm text-gray-400">
                                <strong className="text-white">Note:</strong> False reports may
                                result in action against your account. Please only report content
                                that violates our community guidelines.
                            </p>
                        </div>

                        {/* Actions */}
                        <div className="flex gap-3">
                            <button
                                type="button"
                                onClick={handleClose}
                                className="flex-1 px-6 py-3 bg-zinc-800 hover:bg-zinc-700 text-white font-semibold rounded-lg transition-colors"
                            >
                                Cancel
                            </button>
                            <button
                                type="submit"
                                disabled={!selectedReason || isSubmitting}
                                className="flex-1 px-6 py-3 bg-brand-500 hover:bg-brand-400 text-white font-semibold rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                                {isSubmitting ? 'Submitting...' : 'Submit Report'}
                            </button>
                        </div>
                    </form>
                )}
            </div>
        </div>
    )
}
