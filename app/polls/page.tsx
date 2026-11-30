import { redirect } from 'next/navigation'

/** The older address of "my polls"; the page lives under the profile now. */
export default function LegacyMyPollsPage() {
    redirect('/profile/polls')
}
