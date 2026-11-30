import Link from 'next/link'
import type { ReactNode } from 'react'
import { ArrowLeftIcon } from '@heroicons/react/24/outline'

interface ContentNotFoundProps {
    /** Large icon shown in the round badge, already sized (for example `w-10 h-10`). */
    icon: ReactNode
    title: string
    message: string
    backHref: string
    backLabel: string
}

/** The "this does not exist" card for a single thread or poll opened from a bad or stale link. */
export default function ContentNotFound({
    icon,
    title,
    message,
    backHref,
    backLabel,
}: ContentNotFoundProps) {
    return (
        <div className="max-w-2xl mx-auto text-center py-16">
            <div className="w-20 h-20 mx-auto mb-6 rounded-full bg-zinc-800 flex items-center justify-center text-gray-600">
                {icon}
            </div>
            <h2 className="text-2xl font-bold text-white mb-2">{title}</h2>
            <p className="text-gray-400 mb-8">{message}</p>
            <Link
                href={backHref}
                className="inline-flex items-center gap-2 px-6 py-3 bg-brand-500 hover:bg-brand-400 text-white font-medium rounded-lg transition-colors"
            >
                <ArrowLeftIcon className="w-5 h-5" />
                {backLabel}
            </Link>
        </div>
    )
}
