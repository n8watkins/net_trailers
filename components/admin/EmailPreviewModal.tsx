'use client'

import { useState, useEffect, useRef, useId } from 'react'
import { useFocusTrap } from '@/hooks/useFocusTrap'
import {
    X as XMarkIcon,
    Smartphone as DevicePhoneMobileIcon,
    Monitor as ComputerDesktopIcon,
} from 'lucide-react'
import { useToast } from '@/hooks/useToast'
import { authenticatedFetch } from '@/lib/authenticatedFetch'
import type { EmailTemplate } from './EmailComposer'
import { useEscapeKey } from '../../hooks/useEscapeKey'

interface EmailPreviewModalProps {
    isOpen: boolean
    onClose: () => void
    template: EmailTemplate
    userIds: string[]
    subject?: string
    customMessage?: string
    customHtmlContent?: string
}

type ViewMode = 'desktop' | 'mobile'

export default function EmailPreviewModal({
    isOpen,
    onClose,
    template,
    userIds,
    subject,
    customMessage,
    customHtmlContent,
}: EmailPreviewModalProps) {
    const [loading, setLoading] = useState(false)
    const [html, setHtml] = useState('')
    const [viewMode, setViewMode] = useState<ViewMode>('desktop')
    const [previewUser, setPreviewUser] = useState<{
        userId: string
        displayName: string
        email: string
    } | null>(null)

    const { showError } = useToast()

    useEffect(() => {
        if (isOpen && userIds.length > 0) {
            loadPreview()
        }
    }, [isOpen, template, userIds, subject, customMessage, customHtmlContent])

    const loadPreview = async () => {
        setLoading(true)
        try {
            // Use first selected user for preview
            const targetUserId = userIds[0]

            const response = await authenticatedFetch('/api/admin/email/preview', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    template,
                    userId: targetUserId,
                    subject,
                    customMessage,
                    customHtmlContent,
                }),
            })

            const result = await response.json()

            if (!response.ok) {
                throw new Error(result.error || 'Failed to generate preview')
            }

            setHtml(result.html)
            setPreviewUser(result.previewUser)
        } catch (error) {
            console.error('Failed to load preview:', error)
            showError(error instanceof Error ? error.message : 'Failed to load preview')
        } finally {
            setLoading(false)
        }
    }

    useEscapeKey(isOpen, onClose)

    const dialogRef = useRef<HTMLDivElement>(null)
    const titleId = useId()
    useFocusTrap(dialogRef, isOpen)

    if (!isOpen) return null

    const iframeWidth = viewMode === 'desktop' ? '100%' : '375px'

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
            <div
                ref={dialogRef}
                role="dialog"
                aria-modal="true"
                aria-labelledby={titleId}
                tabIndex={-1}
                className="relative flex h-[90vh] w-full max-w-6xl outline-none flex-col rounded-xl border border-white/10 bg-[#161616] shadow-2xl"
            >
                {/* Header */}
                <div className="flex items-center justify-between border-b border-white/10 p-6">
                    <div className="flex-1">
                        <h2 id={titleId} className="text-2xl font-bold text-white">
                            Email Preview
                        </h2>
                        {previewUser && (
                            <p className="mt-1 text-sm text-gray-400">
                                Previewing as: {previewUser.displayName} ({previewUser.email})
                            </p>
                        )}
                    </div>

                    {/* View Mode Toggle */}
                    <div className="flex gap-2">
                        <button
                            onClick={() => setViewMode('desktop')}
                            className={`flex items-center gap-2 rounded-lg px-4 py-2 transition-colors ${
                                viewMode === 'desktop'
                                    ? 'bg-brand-500 text-white'
                                    : 'bg-white/5 text-gray-400 hover:bg-white/10'
                            }`}
                        >
                            <ComputerDesktopIcon className="h-5 w-5" />
                            Desktop
                        </button>
                        <button
                            onClick={() => setViewMode('mobile')}
                            className={`flex items-center gap-2 rounded-lg px-4 py-2 transition-colors ${
                                viewMode === 'mobile'
                                    ? 'bg-brand-500 text-white'
                                    : 'bg-white/5 text-gray-400 hover:bg-white/10'
                            }`}
                        >
                            <DevicePhoneMobileIcon className="h-5 w-5" />
                            Mobile
                        </button>
                    </div>

                    {/* Close Button */}
                    <button
                        onClick={onClose}
                        aria-label="Close preview"
                        className="ml-4 rounded-lg bg-white/5 p-2 text-gray-400 transition-colors hover:bg-white/10 hover:text-white"
                    >
                        <XMarkIcon className="h-6 w-6" />
                    </button>
                </div>

                {/* Preview Content */}
                <div className="flex flex-1 items-center justify-center overflow-auto bg-black/40 p-6">
                    {loading ? (
                        <div className="flex flex-col items-center gap-4">
                            <div className="h-12 w-12 animate-spin rounded-full border-4 border-brand-400 border-t-transparent" />
                            <p className="text-gray-400">Generating preview...</p>
                        </div>
                    ) : html ? (
                        <div
                            className="transition-all duration-300"
                            style={{
                                width: iframeWidth,
                                maxWidth: '100%',
                            }}
                        >
                            <iframe
                                srcDoc={html}
                                title="Email Preview"
                                className="h-[600px] w-full rounded-lg border-2 border-white/10 bg-white shadow-xl"
                                sandbox="allow-same-origin"
                            />
                        </div>
                    ) : (
                        <p className="text-gray-400">No preview available</p>
                    )}
                </div>

                {/* Footer */}
                <div className="flex items-center justify-between border-t border-white/10 p-6">
                    <div className="text-sm text-gray-400">
                        {userIds.length > 1 && (
                            <p>
                                Preview shown for first selected user. Email will be sent to{' '}
                                {userIds.length} user(s).
                            </p>
                        )}
                    </div>
                    <button
                        onClick={onClose}
                        className="rounded-lg bg-white/10 px-6 py-2 font-semibold text-white transition-colors hover:bg-white/15"
                    >
                        Close Preview
                    </button>
                </div>
            </div>
        </div>
    )
}
