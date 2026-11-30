import type { Metadata } from 'next'

export const metadata: Metadata = {
    title: 'My Rankings - NetTrailers',
}

export default function RankingsLayout({ children }: { children: React.ReactNode }) {
    return children
}
