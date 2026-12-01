import type { Metadata } from 'next'

import { getThreadById } from '@/db/queries/threads'
import { contentMetadata } from '@/lib/pageTitles'

interface Props {
    params: Promise<{ id: string }>
}

/** The tab title and link preview use the thread's own title. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
    const { id } = await params
    try {
        const thread = await getThreadById(id)
        if (thread) return contentMetadata(thread.title, 'Thread')
    } catch (error) {
        console.error('Error loading thread metadata:', error)
    }
    return contentMetadata(undefined, 'Thread')
}

export default function ThreadLayout({ children }: { children: React.ReactNode }) {
    return children
}
