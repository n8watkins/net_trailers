import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

import { createClient } from '@libsql/client'
import { expect, test, type Browser, type Page } from '@playwright/test'

import { stubExternalMedia } from './stub-media'

/**
 * The admin area end to end: the server gate (redirect, 403), the fresh
 * sign-in check, the audit log, the cron routes, the data fixes, and every
 * admin control. The admin cannot email anyone; only the sign-in link is sent.
 *
 * The admin is ADMIN_EMAILS in playwright.config.ts. No email leaves the
 * machine: the e2e server has no email binding.
 */

const ADMIN_EMAIL = 'admin@nettrailers.test'
const stamp = Date.now()
const db = createClient({ url: 'file:.e2e/test.db' })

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

/** Sign in through Auth.js's own email endpoint and the emailed link. */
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

async function newPage(browser: Browser) {
    const page = await browser.newPage()
    await stubExternalMedia(page)
    return page
}

/** Three plain accounts for the users page: one with a name that needs CSV quoting. */
const people = {
    optIn: { id: `optin-${stamp}`, email: `optin-${stamp}@nettrailers.test` },
    unsub: { id: `unsub-${stamp}`, email: `unsub-${stamp}@nettrailers.test` },
    quiet: { id: `quiet-${stamp}`, email: `quiet-${stamp}@nettrailers.test` },
}

test.describe.configure({ mode: 'serial' })

test.beforeAll(async () => {
    const now = Date.now()
    for (const p of Object.values(people)) {
        await db.execute({
            sql: 'INSERT INTO user (id, email, name, createdAt) VALUES (?, ?, ?, ?)',
            args: [p.id, p.email, p.id === people.optIn.id ? 'Opt, "In" =1' : null, now],
        })
    }
})

test.afterAll(() => db.close())

test('signed-out visitors are sent home from /admin', async ({ page }) => {
    const response = await page.request.get('/admin', { maxRedirects: 0 })
    expect(response.status()).toBe(307)
    expect(response.headers().location).toMatch(/\/$/)
    await page.goto('/admin/accounts')
    await expect(page).toHaveURL(/\/$/)
})

test('a signed-in non-admin gets 403 on the pages and the APIs', async ({ browser, baseURL }) => {
    const page = await newPage(browser)
    await signIn(page, baseURL!, `visitor-${stamp}@nettrailers.test`)
    for (const path of [
        '/admin',
        '/admin/users',
        '/admin/activity',
        '/admin/content',
        '/admin/jobs',
        '/admin/system',
        '/admin/system/email',
    ]) {
        const response = await page.goto(path)
        expect(response?.status(), path).toBe(403)
        await expect(page.getByText('This page is only for administrators.')).toBeVisible()
    }
    for (const path of ['/api/admin/users', '/api/admin/audit', '/api/admin/jobs']) {
        expect((await page.request.get(path)).status(), path).toBe(403)
    }
    // The composer is gone: its old address no longer exists for anyone
    for (const path of ['/admin/email', '/admin/email/usage']) {
        expect((await page.goto(path))?.status(), path).toBe(404)
    }
    const send = await page.request.post('/api/admin/email/send', {
        headers: { Origin: baseURL! },
        data: { mode: 'test', template: 'announcement', subject: 'x', customMessage: 'y' },
    })
    expect(send.status()).toBe(404)
    await page.close()
})

test.describe('as the admin', () => {
    let page: Page
    let origin = ''

    test.beforeAll(async ({ browser, baseURL }) => {
        origin = baseURL!
        page = await newPage(browser)
        await signIn(page, baseURL!, ADMIN_EMAIL)
    })

    test.afterAll(async () => {
        await page.close()
    })

    test('the overview shows real data, no stubs, and fits one screen at 1440x900', async () => {
        await page.setViewportSize({ width: 1440, height: 900 })
        await page.goto('/admin')
        await expect(page.getByRole('heading', { name: 'Overview', level: 1 })).toBeVisible()
        for (const gone of [
            'Healthy',
            'System Logs',
            'Status: Active',
            'Every 6 hours',
            'Seed Social',
            'Trigger Demo',
            'Vercel',
            'View Full Documentation',
        ]) {
            await expect(page.getByText(gone)).toHaveCount(0)
        }
        // Email usage against the caps, and the real weekly jobs
        await expect(page.getByRole('link', { name: /Emails this month \d+ \/ \d+/ })).toBeVisible()
        await expect(page.getByText('Mondays at 02:00 UTC')).toBeVisible()
        await expect(page.getByText('Sundays at 02:00 UTC')).toBeVisible()
        // The admin's own sign-up is a real, recent account (user.createdAt)
        await expect(page.getByText(ADMIN_EMAIL).first()).toBeVisible()
        await expect(page.getByText('1969')).toHaveCount(0)
        // One screen: no page scroll
        const height = await page.evaluate(() => document.documentElement.scrollHeight)
        expect(height).toBeLessThanOrEqual(900)
        // No public site footer inside the admin
        await expect(page.locator('footer')).toHaveCount(0)
    })

    test('each overview number opens its page', async () => {
        await page.setViewportSize({ width: 1440, height: 900 })
        const tiles: [RegExp, RegExp][] = [
            [/^Users/, /\/admin\/users$/],
            [/^New this week/, /\/admin\/activity\/signups$/],
            [/^Active this week/, /\/admin\/activity\/views$/],
            [/^Emails this month/, /\/admin\/system\/email$/],
            [/^Jobs/, /\/admin\/jobs$/],
        ]
        for (const [name, url] of tiles) {
            await page.goto('/admin')
            await page
                .getByRole('region', { name: 'Key numbers' })
                .getByRole('link', { name })
                .click()
            await expect(page).toHaveURL(url)
        }
    })

    test('the sidebar reaches every section and tab, marks the current one, and collapses', async () => {
        await page.setViewportSize({ width: 1440, height: 900 })
        await page.goto('/admin')
        const nav = page.getByRole('navigation', { name: 'Admin' })
        const sections: [string, RegExp, string][] = [
            ['Users', /\/admin\/users$/, 'Users'],
            ['Activity', /\/admin\/activity$/, 'Activity'],
            ['Content and Rankings', /\/admin\/content$/, 'Content and Rankings'],
            ['Jobs', /\/admin\/jobs$/, 'Jobs'],
            ['System', /\/admin\/system$/, 'System'],
            ['Overview', /\/admin$/, 'Overview'],
        ]
        for (const [label, url, heading] of sections) {
            await nav.getByRole('link', { name: label, exact: true }).click()
            await expect(page).toHaveURL(url)
            await expect(page.getByRole('heading', { name: heading, level: 1 })).toBeVisible()
            await expect(nav.getByRole('link', { name: label, exact: true })).toHaveAttribute(
                'aria-current',
                'page'
            )
        }
        // Tabs as sub-items in the sidebar
        const subItems: [string, RegExp][] = [
            ['Page views', /\/admin\/activity\/views$/],
            ['Signups', /\/admin\/activity\/signups$/],
            ['Email', /\/admin\/system\/email$/],
            ['Config', /\/admin\/system\/config$/],
            ['Audit log', /\/admin\/system$/],
        ]
        for (const [label, url] of subItems) {
            await nav.getByRole('link', { name: label, exact: true }).click()
            await expect(page).toHaveURL(url)
            await expect(nav.getByRole('link', { name: label, exact: true })).toHaveAttribute(
                'aria-current',
                'page'
            )
        }
        // Collapsed to icons, still navigable, remembered after a reload
        await page.getByRole('button', { name: 'Collapse the sidebar' }).click()
        await expect(nav.getByRole('link', { name: 'Page views' })).toHaveCount(0)
        await page.reload()
        await nav.getByRole('link', { name: 'Jobs' }).click()
        await expect(page).toHaveURL(/\/admin\/jobs$/)
        await page.getByRole('button', { name: 'Expand the sidebar' }).click()
        await expect(nav.getByRole('link', { name: 'Page views' })).toBeVisible()
    })

    test('the tabs inside a section switch pages and are keyboard reachable', async () => {
        await page.setViewportSize({ width: 1440, height: 900 })
        await page.goto('/admin/system')
        const tabs = page.getByRole('navigation', { name: 'System tabs' })
        await expect(tabs.getByRole('link', { name: 'Audit log' })).toHaveAttribute(
            'aria-current',
            'page'
        )
        await tabs.getByRole('link', { name: 'Email' }).focus()
        await page.keyboard.press('Enter')
        await expect(page).toHaveURL(/\/admin\/system\/email$/)
        await expect(page.getByTestId('email-usage')).toContainText(/\d+ \/ \d+/)

        await page.goto('/admin/activity')
        const activityTabs = page.getByRole('navigation', { name: 'Activity tabs' })
        await expect(activityTabs.getByRole('link', { name: 'Logins' })).toHaveAttribute(
            'aria-current',
            'page'
        )
        await activityTabs.getByRole('link', { name: 'Page views' }).click()
        await expect(page).toHaveURL(/\/admin\/activity\/views$/)
    })

    test('on a phone the sidebar is a drawer', async ({ browser }) => {
        const phone = await browser.newPage({ viewport: { width: 390, height: 844 } })
        await phone.context().addCookies(await page.context().cookies())
        await phone.goto('/admin')
        await expect(phone.getByRole('navigation', { name: 'Admin' })).toBeHidden()
        const menu = phone.getByRole('button', { name: 'Open the admin menu' })
        await menu.click()
        const drawer = phone.getByRole('dialog', { name: 'Admin menu' })
        await expect(drawer).toBeVisible()
        await phone.keyboard.press('Escape')
        await expect(drawer).toBeHidden()
        await expect(menu).toBeFocused()
        await menu.click()
        await drawer.getByRole('link', { name: 'Email', exact: true }).click()
        await expect(phone).toHaveURL(/\/admin\/system\/email$/)
        await expect(drawer).toBeHidden()
        await expect(phone.getByText('Admin · System')).toBeVisible()
        // Nothing wider than the screen
        for (const path of [
            '/admin',
            '/admin/users',
            '/admin/activity/views',
            '/admin/system/email',
            '/admin/jobs',
        ]) {
            await phone.goto(path)
            const width = await phone.evaluate(() => document.documentElement.scrollWidth)
            expect(width, path).toBeLessThanOrEqual(390)
        }
        await phone.close()
    })

    test('users: real dates, filters, search, pagination and a quoted CSV', async () => {
        await page.goto('/admin/users')
        await expect(page.getByText('1969')).toHaveCount(0)
        const adminRow = page.getByRole('row', { name: new RegExp(ADMIN_EMAIL) })
        await expect(adminRow).toContainText(new Date().getFullYear().toString())

        const search = page.getByPlaceholder('Search by name or email')
        await search.fill(people.optIn.email)
        await expect(page.getByText('1-1 of 1')).toBeVisible()
        await search.fill('')

        await page.getByRole('button', { name: 'GitHub' }).click()
        await expect(page.getByText('No rows match.')).toBeVisible()
        await page.getByRole('button', { name: 'Email link' }).click()
        await expect(adminRow).toBeVisible()
        await page.getByRole('button', { name: 'Any sign-in' }).click()
        await page.getByRole('button', { name: 'Verified', exact: true }).click()
        // The admin signed in by email link, so is verified; the inserted users are not
        await expect(adminRow).toBeVisible()
        await expect(page.getByRole('row', { name: new RegExp(people.quiet.email) })).toHaveCount(0)
        await page.getByRole('button', { name: 'Unverified' }).click()
        await expect(page.getByRole('row', { name: new RegExp(people.quiet.email) })).toBeVisible()
        await page.getByRole('button', { name: 'Verified or not' }).click()

        await search.fill(people.optIn.email)
        const download = page.waitForEvent('download')
        await page.getByRole('button', { name: 'Export CSV' }).click()
        const csv = await readFile(await (await download).path(), 'utf8')
        const [header, row] = csv.split('\r\n')
        expect(header).toBe('"Name","Email","Joined","Last Sign In","Verified","Provider"')
        expect(row.startsWith(`"Opt, ""In"" =1","${people.optIn.email}",`)).toBe(true)
        await search.fill('')

        // Pagination: 25 a page once there are more rows than that
        for (let i = 0; i < 26; i++) {
            await db.execute({
                sql: 'INSERT INTO user (id, email, createdAt) VALUES (?, ?, ?)',
                args: [`page-${stamp}-${i}`, `page-${stamp}-${i}@nettrailers.test`, Date.now()],
            })
        }
        await page.reload()
        await expect(page.getByText(/^1-25 of \d+$/)).toBeVisible()
        await page.getByRole('button', { name: 'Next page' }).click()
        await expect(page.getByText(/^26-\d+ of \d+$/)).toBeVisible()
        await page.getByRole('button', { name: 'Previous page' }).click()
        await expect(page.getByText(/^1-25 of \d+$/)).toBeVisible()
    })

    test('the old accounts and sign-ups links still land on their new pages', async () => {
        await page.goto('/admin/accounts')
        await expect(page).toHaveURL(/\/admin\/users$/)
        await page.goto('/admin/signups')
        await expect(page).toHaveURL(/\/admin\/activity\/signups$/)
    })

    test('activity: sign-ups, logins and page views by week and month', async () => {
        await page.goto('/admin/activity/signups')
        await page.getByRole('button', { name: 'This week' }).click()
        const search = page.getByPlaceholder('Search by name or email')
        await search.fill(people.optIn.email)
        await expect(page.getByText(people.optIn.email)).toBeVisible()
        await page.getByRole('button', { name: 'This month' }).click()
        await search.fill(ADMIN_EMAIL)
        await expect(page.getByText(ADMIN_EMAIL).first()).toBeVisible()

        await page.goto('/admin/activity')
        // Every sign-in records a login event
        await expect(page.getByText(ADMIN_EMAIL).first()).toBeVisible()
        await page.getByRole('button', { name: 'This week' }).click()
        await expect(page.getByText(ADMIN_EMAIL).first()).toBeVisible()
        // One user's activity
        await page.getByRole('link', { name: ADMIN_EMAIL }).first().click()
        await expect(page).toHaveURL(/userId=/)
        await expect(page.getByText(`Only ${ADMIN_EMAIL}.`)).toBeVisible()
        await page.getByRole('link', { name: 'Show everyone' }).click()
        await expect(page).not.toHaveURL(/userId=/)

        await page.goto('/admin/activity/views')
        await expect(page.getByRole('heading', { name: 'Activity', level: 1 })).toBeVisible()

        const logins = await (await page.request.get('/api/admin/activity?type=login')).json()
        expect(logins.activities.length).toBeGreaterThan(0)
        expect(logins.activities.every((a: { type: string }) => a.type === 'login')).toBe(true)
        expect((await page.request.get('/api/admin/activity?type=logins')).status()).toBe(400)
    })

    test('content: counts, rankings and reports', async () => {
        await db.execute({
            sql: `INSERT INTO rankings (id, userId, userName, userUsername, title, rankedItems, isPublic, itemCount, createdAt, updatedAt)
                  VALUES (?, ?, 'Opt In', 'optin', ?, '[]', 1, 3, ?, ?)`,
            args: [`rank-${stamp}`, people.optIn.id, `Ranking ${stamp}`, Date.now(), Date.now()],
        })
        await page.goto('/admin/content')
        await expect(
            page.getByRole('heading', { name: 'Content and Rankings', level: 1 })
        ).toBeVisible()
        await page.getByPlaceholder('Search by title or owner').fill(stamp.toString())
        await expect(page.getByRole('link', { name: `Ranking ${stamp}` })).toHaveAttribute(
            'href',
            `/rankings/rank-${stamp}`
        )
        await page.getByRole('button', { name: 'Private' }).click()
        await expect(page.getByRole('link', { name: `Ranking ${stamp}` })).toHaveCount(0)
        await page.getByRole('button', { name: 'Public' }).click()
        await expect(page.getByRole('link', { name: `Ranking ${stamp}` })).toBeVisible()
        await page.getByRole('button', { name: 'All', exact: true }).last().click()
        await expect(page.getByText('Nobody has reported anything.')).toBeVisible()
    })

    test('jobs: confirm, run for me, confirm before all users, last run recorded', async () => {
        await page.goto('/admin/jobs')
        const cache = page.getByTestId('job-cache')
        await cache.getByRole('button', { name: 'Run for me only' }).click()
        const mine = page.getByRole('dialog', {
            name: /Run the collection cache refresh for you only/,
        })
        await mine.getByRole('button', { name: 'Run for me only' }).click()
        await expect(page.getByText(/Collection cache refresh done/)).toBeVisible()
        await expect(cache).toContainText('by admin, admin only')

        await cache.getByRole('button', { name: 'Run for all users...' }).click()
        const dialog = page.getByRole('dialog', {
            name: /Run the collection cache refresh for all users/,
        })
        await expect(dialog).toContainText("Refreshes every user's collections")
        await dialog.getByRole('button', { name: 'Cancel' }).click()
        await cache.getByRole('button', { name: 'Run for all users...' }).click()
        await dialog.getByRole('button', { name: 'Run for all users' }).click()
        await expect(page.getByText(/Collection cache refresh done/)).toBeVisible()
        await expect(cache).toContainText('by admin')

        await page.getByTestId('job-trending').getByText('What it does').click()
        await expect(page.getByText('Fetches the current trending movies')).toBeVisible()

        await page.goto('/admin/system')
        await expect(page.getByTestId('audit-log')).toContainText('Ran cache (all)')
        await page.goto('/admin/system/config')
        await expect(page.getByText('EMAIL_DAILY_CAP')).toBeVisible()
        await expect(page.locator('#admin-main').getByText(ADMIN_EMAIL)).toBeVisible()
    })

    test('the stats for admin.n8builds.dev are service-only and carry totals only', async () => {
        // An admin session is not enough (the Worker also answers 404 to this path from outside)
        expect((await page.request.get('/api/internal/admin-stats')).status()).toBe(401)
        const response = await page.request.get('/api/internal/admin-stats', {
            headers: { Authorization: 'Bearer e2e-only-cron-secret' },
        })
        expect(response.status()).toBe(200)
        const stats = await response.json()
        expect(stats).toMatchObject({ schema: 1, app: 'nettrailers', name: 'NetTrailers' })
        expect(stats.tile.headline.value).toBeGreaterThan(0)
        expect(stats.jobs.map((j: { key: string }) => j.key)).toEqual(['trending', 'cache'])
        // No addresses, names or ids anywhere in it
        const body = JSON.stringify(stats)
        expect(body).not.toContain('@nettrailers.test')
        expect(body).not.toContain(people.optIn.id)
    })

    test('the cron routes cannot be started with an admin session', async () => {
        for (const route of ['update-trending', 'refresh-collection-cache']) {
            const response = await page.request.get(`/api/cron/${route}?adminOnly=false`)
            expect(response.status(), route).toBe(401)
        }
    })

    test('a stale sign-in must sign in again before running jobs', async () => {
        await db.execute({
            sql: 'UPDATE session SET createdAt = ? WHERE userId = (SELECT id FROM user WHERE email = ?)',
            args: [Date.now() - 16 * 60 * 1000, ADMIN_EMAIL],
        })
        await page.goto('/admin/jobs')
        // The confirm dialog says so up front and offers to sign in again
        await page
            .getByTestId('job-cache')
            .getByRole('button', { name: 'Run for all users...' })
            .click()
        const confirm = page.getByRole('dialog', {
            name: /Run the collection cache refresh for all users/,
        })
        await expect(
            confirm.getByText('This needs a sign-in from the last 15 minutes')
        ).toBeVisible()
        await expect(
            confirm.getByRole('button', { name: 'Sign out and sign in again' })
        ).toBeVisible()
        await expect(confirm.getByRole('button', { name: 'Run for all users' })).toHaveCount(0)
        await confirm.getByRole('button', { name: 'Cancel' }).click()

        const job = await page.request.post('/api/admin/jobs/cache', {
            headers: { Origin: origin },
            data: { scope: 'admin' },
        })
        expect(job.status()).toBe(403)
        expect((await job.json()).code).toBe('reauth_required')
    })

    test('bad request bodies get a 400 without internals', async () => {
        // A fresh sign-in again (the previous test made it stale), so validation is reached
        await db.execute({
            sql: 'UPDATE session SET createdAt = ? WHERE userId = (SELECT id FROM user WHERE email = ?)',
            args: [Date.now(), ADMIN_EMAIL],
        })
        const response = await page.request.post('/api/admin/jobs/cache', {
            headers: { Origin: origin },
            data: { scope: 'everyone' },
        })
        expect(response.status()).toBe(400)
        expect(await response.json()).toEqual({ error: 'Invalid request body' })
    })
})
