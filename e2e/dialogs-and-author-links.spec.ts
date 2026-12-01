import { mkdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'

import { expect, test, type Page } from '@playwright/test'

import { stubExternalMedia } from './stub-media'

/**
 * Two things only a browser shows: Tab keeps moving inside a dialog opened
 * from another dialog (hooks/useFocusTrap.ts), and an author's name is a link
 * to their profile only while that profile is public.
 */

const stamp = Date.now()
const EMAIL = `dialogs-${stamp}@nettrailers.test`
const SHOTS = join(process.cwd(), '.e2e', 'shots')

async function readMagicLink(email: string): Promise<string> {
    const file = join(process.cwd(), '.e2e', 'magic-links', `${email.toLowerCase()}.txt`)
    for (let i = 0; i < 50; i++) {
        try {
            return (await readFile(file, 'utf8')).trim()
        } catch {
            await new Promise((resolve) => setTimeout(resolve, 200))
        }
    }
    throw new Error(`No magic link written to ${file}`)
}

async function signIn(page: Page, baseURL: string, email: string) {
    const { csrfToken } = await (await page.request.get('/api/auth/csrf')).json()
    const response = await page.request.post('/api/auth/signin/email', {
        headers: { Origin: baseURL, 'X-Auth-Return-Redirect': '1' },
        form: {
            email,
            csrfToken,
            callbackUrl: baseURL,
            'cf-turnstile-response': 'XXXX.DUMMY.TOKEN.XXXX',
        },
    })
    expect((await response.json()).url).toContain('verify-request')
    await page.goto(await readMagicLink(email))
}

async function shot(page: Page, name: string) {
    await mkdir(SHOTS, { recursive: true })
    await page.screenshot({ path: join(SHOTS, `${name}.png`) })
}

test.describe.configure({ mode: 'serial' })

let page: Page
let userId = ''

test.beforeAll(async ({ browser, baseURL }) => {
    page = await browser.newPage()
    await stubExternalMedia(page)
    await signIn(page, baseURL!, EMAIL)
    userId = (await (await page.request.get('/api/auth/session')).json()).user.id
})

test.afterAll(async () => {
    await page.close()
})

test('Tab moves through a dialog opened from another dialog', async ({ baseURL }) => {
    const headers = { Origin: baseURL! }
    await page.goto('/settings/share')
    await expect(page.getByRole('button', { name: 'Manage Sharing' })).toBeVisible()

    // One share to manage, of a collection with saved titles (a link holds a
    // collection's saved titles, so one without any cannot be shared). A new
    // account's built-in collections are saved by its first page load, so wait
    // for them before adding one next to them.
    let preferences: { userCreatedWatchlists?: unknown[] } | undefined
    await expect
        .poll(
            async () => {
                const res = await page.request.get('/api/user/preferences')
                preferences = (await res.json()).preferences
                return preferences?.userCreatedWatchlists?.length ?? 0
            },
            { timeout: 20_000 }
        )
        .toBeGreaterThan(0)
    const movies = await (await page.request.get('/api/movies/trending')).json()
    const collectionId = `dialogs-${stamp}`
    const saved = await page.request.put('/api/user/preferences', {
        headers,
        data: {
            preferences: {
                ...preferences,
                userCreatedWatchlists: [
                    ...(preferences?.userCreatedWatchlists ?? []),
                    {
                        id: collectionId,
                        name: 'Dialog check',
                        items: movies.results
                            .slice(0, 2)
                            .map((m: object) => ({ ...m, media_type: 'movie' })),
                        createdAt: Date.now(),
                        updatedAt: Date.now(),
                        collectionType: 'manual',
                        displayAsRow: false,
                        order: 99,
                        enabled: true,
                    },
                ],
            },
        },
    })
    expect(saved.ok(), await saved.text()).toBe(true)
    const created = await page.request.post('/api/shares/create', {
        headers,
        data: { collectionId },
    })
    expect(created.ok(), await created.text()).toBe(true)

    await page.getByRole('button', { name: 'Manage Sharing' }).click()
    const outer = page.getByRole('dialog', { name: 'Manage Shares' })
    await expect(outer).toBeVisible()
    await outer.getByRole('button', { name: 'Manage', exact: true }).click()
    await expect(page.getByRole('dialog')).toHaveCount(2)
    const inner = page.getByRole('dialog').last()
    await expect(inner).toBeVisible()
    await shot(page, 'share-dialog-over-manage-shares')

    // Each Tab lands on a control inside the top dialog, and not always the same one
    const seen = new Set<string>()
    for (let i = 0; i < 6; i++) {
        await page.keyboard.press('Tab')
        const where = await inner.evaluate((dialog) => {
            const active = document.activeElement
            if (!active || !dialog.contains(active)) return null
            const all = Array.from(dialog.querySelectorAll('*'))
            return `${active.tagName}#${all.indexOf(active)}`
        })
        expect(where, `Tab ${i + 1} left the top dialog`).not.toBeNull()
        seen.add(where!)
    }
    expect(seen.size).toBeGreaterThanOrEqual(3)

    // Shift+Tab also stays inside it
    await page.keyboard.press('Shift+Tab')
    expect(await inner.evaluate((dialog) => dialog.contains(document.activeElement))).toBe(true)

    // Escape closes only the top dialog and focus goes back into the one below
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(1)
    await expect(outer).toBeVisible()
    expect(await outer.evaluate((dialog) => dialog.contains(document.activeElement))).toBe(true)
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)
})

test('an author name links to the profile only while it is public', async ({ baseURL }) => {
    const headers = { Origin: baseURL! }
    const movies = await (await page.request.get('/api/movies/trending')).json()
    const title = `Author link check ${stamp}`
    const created = await page.request.post('/api/rankings', {
        headers,
        data: { title, itemCount: 3, isPublic: true },
    })
    expect(created.status(), await created.text()).toBe(201)
    const rankingId: string = (await created.json()).ranking.id
    const saved = await page.request.patch(`/api/rankings/${rankingId}`, {
        headers,
        data: {
            rankedItems: movies.results.slice(0, 3).map((content: unknown, index: number) => ({
                position: index + 1,
                content,
                addedAt: Date.now(),
            })),
        },
    })
    expect(saved.status(), await saved.text()).toBe(200)

    // A new account's profile is private: the name is plain text
    await page.goto(`/rankings/${rankingId}`)
    await expect(page.getByRole('heading', { name: title }).first()).toBeVisible()
    await expect(page.locator(`main a[href^="/users/"]`)).toHaveCount(0)
    await shot(page, 'ranking-author-private')

    // Switched on (the first save of a new account also creates its profile):
    // the name becomes a link, and the profile opens
    const patched = await page.request.patch(`/api/profiles/${userId}`, {
        headers,
        data: { visibility: { enablePublicProfile: true, showRankings: true } },
    })
    expect(patched.ok(), await patched.text()).toBe(true)
    await page.reload()
    const link = page.locator(`main a[href^="/users/"]`).first()
    await expect(link).toBeVisible()
    await shot(page, 'ranking-author-public')
    await link.click()
    await expect(page).toHaveURL(/\/users\//)
    await expect(page.getByText('Profile not available')).toHaveCount(0)
    await expect(page.getByText(title).first()).toBeVisible()
})

test('a new account switches its public profile on in settings and it stays on', async ({
    browser,
    baseURL,
}) => {
    // A fresh account, which has no profile saved yet
    const fresh = await browser.newPage()
    await stubExternalMedia(fresh)
    await signIn(fresh, baseURL!, `profile-${stamp}@nettrailers.test`)
    const freshId = (await (await fresh.request.get('/api/auth/session')).json()).user.id

    await fresh.goto('/settings/profile')
    const toggle = fresh.locator('#enablePublicProfile')
    await expect(toggle).toBeAttached()
    await expect(toggle).not.toBeChecked()
    await fresh.getByText('Enable Public Profile').click()
    await expect(toggle).toBeChecked()

    // Saved on the server, not only in the page
    await expect
        .poll(
            async () => {
                const res = await fresh.request.get(`/api/profiles/${freshId}`)
                if (!res.ok()) return null
                return (await res.json()).profile?.visibility?.enablePublicProfile ?? null
            },
            { timeout: 15_000 }
        )
        .toBe(true)

    await fresh.reload()
    await expect(fresh.locator('#enablePublicProfile')).toBeChecked()
    await fresh.screenshot({ path: join(SHOTS, 'profile-settings-public-on.png') })

    // And a visitor can open the profile
    const visitor = await browser.newPage()
    await stubExternalMedia(visitor)
    await visitor.goto(`/users/${freshId}`)
    await expect(visitor.getByText('Profile not available')).toHaveCount(0)
    await visitor.close()
    await fresh.close()
})
