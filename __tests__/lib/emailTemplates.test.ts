/**
 * @jest-environment node
 *
 * The shared email layout and the sign-in template: footer links, no em
 * dashes, a text version, and no unsubscribe or preferences links.
 */

import { signInEmail } from '@/lib/email/templates'

const EM_DASH = '\u2014'
const LINK = 'https://net-trailers.n8builds.dev/api/auth/callback/email?token=t&email=a%40b.c'

describe('sign-in email', () => {
    it('has HTML, a text version and the portfolio footer', async () => {
        const email = await signInEmail(LINK)
        expect(email.html.length).toBeGreaterThan(500)
        expect(email.text.length).toBeGreaterThan(40)
        expect(email.html).toContain('href="https://n8builds.dev"')
        expect(email.html).toContain('href="https://portfolio.n8builds.dev/projects/net-trailers"')
        expect(email.html).toContain('/email/nettrailers-mark-96.png')
        expect(email.html).toContain('https://net-trailers.n8builds.dev/email/n8builds-mark-48.png')
        expect(email.text).toContain('portfolio project by n8builds.dev')
        expect(`${email.subject}${email.html}${email.text}`).not.toContain(EM_DASH)
    })

    it('uses the dark site palette by default, with the light variant behind a media query', async () => {
        const { html } = await signInEmail(LINK)
        expect(html).toContain('bgcolor="#0a0a0a"')
        expect(html).toContain('#ff5a61')
        expect(html).toContain('@media (prefers-color-scheme:light)')
        expect(html).not.toMatch(/text-transform:\s*uppercase/)
    })

    it('carries no unsubscribe or preferences links', async () => {
        const email = await signInEmail(LINK)
        expect('unsubscribeUrl' in email).toBe(false)
        for (const part of [email.html, email.text]) {
            expect(part).not.toMatch(/unsubscribe/i)
            expect(part).not.toMatch(/email preferences/i)
        }
    })

    it('contains the link, escaped in the HTML', async () => {
        const email = await signInEmail('https://x.test/cb?token=a&b=<c>')
        expect(email.html).toContain('token=a&amp;b=&lt;c&gt;')
        expect(email.html).not.toContain('<c>')
        expect(email.text).toContain('https://x.test/cb?token=a&b=<c>')
    })
})
