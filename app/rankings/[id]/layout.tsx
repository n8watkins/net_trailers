import type { Metadata } from 'next'

import { getRanking } from '@/db/queries/rankings'
import { contentMetadata } from '@/lib/pageTitles'

interface Props {
    params: Promise<{ id: string }>
}

/** The tab title and link preview use the ranking's own title, for public rankings only. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
    const { id } = await params
    try {
        const ranking = await getRanking(id)
        if (ranking?.isPublic) {
            return contentMetadata(ranking.title, 'Ranking', ranking.description || undefined)
        }
    } catch (error) {
        console.error('Error loading ranking metadata:', error)
    }
    return contentMetadata(undefined, 'Ranking')
}

export default function RankingLayout({ children }: { children: React.ReactNode }) {
    return children
}
