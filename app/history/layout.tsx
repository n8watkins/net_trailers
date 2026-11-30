import type { Metadata } from 'next'

export const metadata: Metadata = {
    title: 'Watch History - NetTrailers',
}

export default function HistoryLayout({ children }: { children: React.ReactNode }) {
    return children
}
