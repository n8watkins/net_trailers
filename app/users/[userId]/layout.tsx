import type { Metadata } from 'next'

import { getProfile, getProfileByUsername } from '@/db/queries/profiles'
import { contentMetadata } from '@/lib/pageTitles'

interface Props {
    params: Promise<{ userId: string }>
}

/** The tab title uses the profile's display name, for profiles that are public. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
    const { userId } = await params
    try {
        const profile = (await getProfileByUsername(userId)) ?? (await getProfile(userId))
        if (profile?.displayName && profile.visibility?.enablePublicProfile !== false) {
            return contentMetadata(profile.displayName, 'Profile')
        }
    } catch (error) {
        console.error('Error loading profile metadata:', error)
    }
    return contentMetadata(undefined, 'Profile')
}

export default function PublicProfileLayout({ children }: { children: React.ReactNode }) {
    return children
}
