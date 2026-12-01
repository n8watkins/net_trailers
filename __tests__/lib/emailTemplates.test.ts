/**
 * @jest-environment node
 *
 * The shared email layout and the four templates: escaping, footer links, no
 * em dashes, a text version, and the subject builders.
 */

import { nameList, oneLine } from '@/lib/email/subjects'
import { announcementEmail, customEmail, signInEmail } from '@/lib/email/templates'
import { unsubscribeUrl } from '@/lib/email/brand'

const EM_DASH = '—'
const token = 'tok/a&b=c'

async function all() {
    return {
        'sign-in': await signInEmail(
            'https://net-trailers.n8builds.dev/api/auth/callback/email?token=t&email=a%40b.c'
        ),
        announcement: await announcementEmail({
            userName: 'Maya',
            subject: 'Maintenance',
            message: 'Offline Saturday.\nBack soon.',
            unsubscribeToken: token,
        }),
        custom: await customEmail({
            userName: 'Maya',
            subject: 'Forums',
            htmlContent: '<p>Hello</p><h2>New</h2><ul><li>Polls</li></ul>',
            unsubscribeToken: token,
        }),
    }
}

describe('email templates', () => {
    it('every email has HTML, a text version and the portfolio footer', async () => {
        for (const email of Object.values(await all())) {
            expect(email.html.length).toBeGreaterThan(500)
            expect(email.text.length).toBeGreaterThan(40)
            expect(email.html).toContain('href="https://n8builds.dev"')
            expect(email.html).toContain(
                'href="https://portfolio.n8builds.dev/projects/net-trailers"'
            )
            expect(email.html).toContain('/email/nettrailers-mark-96.png')
            expect(email.html).toContain(
                'https://net-trailers.n8builds.dev/email/n8builds-mark-48.png'
            )
            expect(email.text).toContain('portfolio project by n8builds.dev')
            expect(`${email.subject}${email.html}${email.text}`).not.toContain(EM_DASH)
        }
    })

    it('uses the dark site palette by default, with the light variant behind a media query', async () => {
        const { html } = (await all()).announcement
        expect(html).toContain('bgcolor="#0a0a0a"')
        expect(html).toContain('#ff5a61')
        expect(html).toContain('@media (prefers-color-scheme:light)')
        expect(html).not.toMatch(/text-transform:\s*uppercase/)
    })

    it('puts the unsubscribe and preferences links on every email except sign-in', async () => {
        const link = unsubscribeUrl(token)
        expect(link).toContain('/unsubscribe?token=tok%2Fa%26b%3Dc')
        for (const [name, email] of Object.entries(await all())) {
            if (name === 'sign-in') {
                expect(email.html).not.toContain('Unsubscribe')
                expect(email.html).not.toContain('Email preferences')
                expect(email.text).not.toContain('Unsubscribe')
                expect('unsubscribeUrl' in email).toBe(false)
            } else {
                expect(email.html).toContain('Unsubscribe')
                expect(email.html).toContain('Email preferences')
                expect(email.html).toContain(link.replace(/&/g, '&amp;'))
                expect(email.text).toContain(`Unsubscribe: ${link}`)
                expect((email as { unsubscribeUrl: string }).unsubscribeUrl).toBe(link)
            }
        }
    })

    it('escapes user-written values', async () => {
        const evil = await announcementEmail({
            userName: '<i>x</i>',
            subject: '<script>1</script>',
            message: '<img src=x onerror=1>',
        })
        expect(evil.html).not.toContain('<script>1')
        expect(evil.html).not.toContain('<img src=x')
        expect(evil.html).toContain('&lt;script&gt;1&lt;/script&gt;')
    })

    it('signs announcements off as the NetTrailers team; no token means no unsubscribe link', async () => {
        const { announcement } = await all()
        expect(announcement.html).toContain('The NetTrailers team')
        expect(announcement.text).toContain('The NetTrailers team')
        const bare = await announcementEmail({ userName: 'M', subject: 'S', message: 'm' })
        expect(bare.unsubscribeUrl).toBeNull()
    })
})

describe('subject helpers', () => {
    it('helpers', () => {
        expect(nameList(['A', 'B', 'C', 'D', 'E'])).toBe('A, B and 3 others')
        expect(oneLine('a  b\nc', 10)).toBe('a b c')
        expect(oneLine('one two three four', 9)).toBe('one two...')
    })
})
