import type { Metadata } from 'next'
import LegalPageShell from '@/components/layout/LegalPageShell'

export const metadata: Metadata = {
    title: 'Unsubscribe - NetTrailers',
    description: 'NetTrailers no longer sends announcement or notification emails',
}

/*
 * Old emails linked here (/unsubscribe?token=..., and /unsubscribed and
 * /api/email/unsubscribe through the redirects in next.config.js). The page
 * is static: it reads no token and changes nothing.
 */
const LAST_UPDATED = 'November 30, 2026'

export default function UnsubscribePage() {
    return (
        <LegalPageShell title="Unsubscribe" lastUpdated={LAST_UPDATED}>
            <div className="prose prose-lg prose-gray max-w-none">
                <div className="space-y-8 text-gray-300">
                    <section>
                        <h2 className="text-2xl font-semibold text-white mb-4">
                            Nothing to unsubscribe from
                        </h2>
                        <p className="mb-4">
                            NetTrailers no longer sends announcement or notification emails, so
                            there is nothing to unsubscribe from. If you followed a link in an older
                            email, you do not need to do anything.
                        </p>
                        <p className="mb-4">
                            A sign-in link is only emailed when you ask for one. If you did not ask
                            for it, ignore it: nobody can sign in without the link.
                        </p>
                    </section>
                </div>
            </div>
        </LegalPageShell>
    )
}
