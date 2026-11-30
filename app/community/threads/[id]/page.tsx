import { redirect } from 'next/navigation'

interface LegacyThreadRedirectProps {
    params: Promise<{ id: string }>
}

/** The older address of a thread (`/community/threads/<id>`): send it to the current one. */
export default async function LegacyThreadRedirect({ params }: LegacyThreadRedirectProps) {
    const { id } = await params
    redirect(`/community/thread/${encodeURIComponent(id)}`)
}
