import { Metadata } from 'next'

import { pageTitle } from '@/lib/pageTitles'
import { requestOrigin } from '@/lib/requestOrigin'
import { selfFetch } from '@/lib/selfFetch'

interface Props {
    params: Promise<{ shareId: string }>
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
    const { shareId } = await params

    // Fetch share data for metadata
    let collectionName = 'Shared Collection'
    let description = 'View this shared collection on NetTrailers'

    try {
        const response = await selfFetch(`/api/shares/${encodeURIComponent(shareId)}`, {
            cache: 'no-store', // Don't cache to ensure fresh data
        })

        if (response.ok) {
            const data = await response.json()
            if (data.success && data.data) {
                const shareData = data.data
                collectionName = shareData.share.collectionName
                const itemCount = shareData.share.itemCount
                const ownerName = shareData.ownerName || ''

                description = ownerName
                    ? `${ownerName} shared "${collectionName}" with ${itemCount} ${itemCount === 1 ? 'title' : 'titles'}`
                    : `"${collectionName}" - ${itemCount} ${itemCount === 1 ? 'title' : 'titles'}`
            }
        }
    } catch (error) {
        console.error('Error fetching share metadata:', error)
    }

    const url = `${await requestOrigin()}/shared/${shareId}`

    return {
        title: pageTitle(collectionName),
        description,
        openGraph: {
            title: collectionName,
            description,
            url,
            siteName: 'NetTrailers',
            type: 'website',
            images: [
                {
                    url: `/shared/${shareId}/opengraph-image`,
                    width: 1200,
                    height: 630,
                    alt: collectionName,
                },
            ],
        },
        twitter: {
            card: 'summary_large_image',
            title: collectionName,
            description,
            images: [`/shared/${shareId}/opengraph-image`],
        },
        other: {
            'og:type': 'article',
            'article:published_time': new Date().toISOString(),
        },
    }
}

export default function SharedCollectionLayout({ children }: { children: React.ReactNode }) {
    return <>{children}</>
}
