import type { Metadata } from 'next'

import { getPollById } from '@/db/queries/polls'
import { contentMetadata } from '@/lib/pageTitles'

interface Props {
    params: Promise<{ id: string }>
}

/** The tab title and link preview use the poll's question, unless the poll is hidden. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
    const { id } = await params
    try {
        const poll = await getPollById(id)
        if (poll && !poll.isHidden) return contentMetadata(poll.question, 'Poll')
    } catch (error) {
        console.error('Error loading poll metadata:', error)
    }
    return contentMetadata(undefined, 'Poll')
}

export default function PollLayout({ children }: { children: React.ReactNode }) {
    return children
}
