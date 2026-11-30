import { redirect } from 'next/navigation'

/** The older address of "my threads"; the page lives under the profile now. */
export default function LegacyMyThreadsPage() {
    redirect('/profile/threads')
}
