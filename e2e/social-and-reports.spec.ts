import { mkdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'

import { expect, test, type Browser, type Page } from '@playwright/test'

import { stubExternalMedia } from './stub-media'

/**
 * Three signed-in people, end to end: an author posts a thread and a poll, a
 * visitor likes, replies and reports, the author gets in-app notifications,
 * and the admin acts on the reports. The visitor and the admin use a phone
 * viewport, because that is where the report flag and the reports table are
 * tight. Screenshots go to .e2e/shots for a human look.
 */

const stamp = Date.now()
const AUTHOR = `author-${stamp}@nettrailers.test`
const VISITOR = `visitor-${stamp}@nettrailers.test`
const ADMIN = 'admin@nettrailers.test'
const PHONE = { width: 390, height: 844 }
const SHOTS = join(process.cwd(), '.e2e', 'shots')

const threadTitle = `Report and notify check ${stamp}`
const pollQuestion = `Which cut of a long film is the one to watch, the theatrical or the extended one ${stamp}?`

let threadId = ''
let pollId = ''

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

async function newPage(browser: Browser, viewport?: { width: number; height: number }) {
    const page = await browser.newPage(viewport ? { viewport } : undefined)
    await stubExternalMedia(page)
    return page
}

async function shot(page: Page, name: string) {
    await mkdir(SHOTS, { recursive: true })
    await page.screenshot({ path: join(SHOTS, `${name}.png`) })
}

/** No element may make the page scroll sideways. */
async function expectNoSidewaysScroll(page: Page) {
    const [scrollWidth, width] = await page.evaluate(() => [
        document.documentElement.scrollWidth,
        window.innerWidth,
    ])
    expect(scrollWidth).toBeLessThanOrEqual(width)
}

test.describe.configure({ mode: 'serial' })

test('the author posts a thread and a poll, and sees no report flag on them', async ({
    browser,
    baseURL,
}) => {
    const page = await newPage(browser)
    await signIn(page, baseURL!, AUTHOR)

    const thread = await page.request.post('/api/threads', {
        headers: { Origin: baseURL! },
        data: {
            title: threadTitle,
            content: 'A thread made by the end-to-end test.',
            category: 'general',
        },
    })
    expect(thread.status()).toBe(201)
    threadId = (await thread.json()).thread.id

    const poll = await page.request.post('/api/polls', {
        headers: { Origin: baseURL! },
        data: { question: pollQuestion, options: ['Theatrical', 'Extended'], category: 'movies' },
    })
    expect(poll.status()).toBe(201)
    pollId = (await poll.json()).pollId

    await page.goto(`/community/thread/${threadId}`)
    await expect(page.getByRole('heading', { name: threadTitle })).toBeVisible()
    await expect(page.getByRole('button', { name: /^Report this/ })).toHaveCount(0)
    await page.close()
})

test('a visitor on a phone likes, replies and reports', async ({ browser, baseURL }) => {
    const page = await newPage(browser, PHONE)
    await signIn(page, baseURL!, VISITOR)

    const like = await page.request.post(`/api/threads/${threadId}/like`, {
        headers: { Origin: baseURL! },
    })
    expect(like.ok()).toBe(true)

    await page.goto(`/community/thread/${threadId}`)
    await expect(page.getByRole('heading', { name: threadTitle })).toBeVisible()

    await page.getByPlaceholder('Share your thoughts...').fill('A reply from the visitor.')
    await page.getByRole('button', { name: 'Post Reply' }).click()
    await expect(page.getByText('A reply from the visitor.')).toBeVisible()

    // The flag is there for someone else's thread, and not for the visitor's own reply
    const flag = page.getByRole('button', { name: 'Report this thread' })
    await expect(flag).toBeVisible()
    await expect(page.getByRole('button', { name: 'Report this reply' })).toHaveCount(0)
    await expectNoSidewaysScroll(page)
    await flag.scrollIntoViewIfNeeded()
    await shot(page, 'phone-thread-with-flag')

    await flag.click()
    const dialog = page.getByRole('dialog', { name: /Report thread/i })
    await expect(dialog).toBeVisible()
    await shot(page, 'phone-report-window')
    await dialog.getByRole('button', { name: /^Spam/ }).click()
    await dialog.getByRole('button', { name: 'Submit Report' }).click()
    await expect(dialog.getByText('Report Submitted')).toBeVisible()
    await expect(dialog).toBeHidden({ timeout: 10_000 })

    // The poll: the flag next to a long title
    await page.goto(`/community/polls/${pollId}`)
    await expect(page.getByRole('heading', { name: pollQuestion })).toBeVisible()
    const pollFlag = page.getByRole('button', { name: 'Report this poll' })
    await expect(pollFlag).toBeVisible()
    await expectNoSidewaysScroll(page)
    await shot(page, 'phone-poll-with-flag')
    await pollFlag.click()
    const pollDialog = page.getByRole('dialog', { name: /Report poll/i })
    await pollDialog.getByRole('button', { name: /^Off-Topic/ }).click()
    await pollDialog.getByRole('button', { name: 'Submit Report' }).click()
    await expect(pollDialog.getByText('Report Submitted')).toBeVisible()
    await page.close()
})

test('the author is told in the bell, and not by email', async ({ browser, baseURL }) => {
    const page = await newPage(browser)
    await signIn(page, baseURL!, AUTHOR)
    await page.goto('/community')

    const bell = page.locator('[aria-label^="Notifications"]').first()
    await expect(bell).toHaveAttribute('aria-label', /unread/, { timeout: 20_000 })
    await bell.click()
    const panel = page.getByRole('dialog', { name: 'Notifications' })
    await expect(panel.getByText(/liked your thread/)).toBeVisible()
    await expect(panel.getByText(/replied to your thread/)).toBeVisible()
    await shot(page, 'desktop-bell')

    // Opening the reply notification leads to the thread
    await panel.getByText(/replied to your thread/).click()
    await expect(page).toHaveURL(new RegExp(`/community/thread/${threadId}`))
    await page.close()
})

test('the admin dismisses one report and removes the other item, on a phone', async ({
    browser,
    baseURL,
}) => {
    const page = await newPage(browser, PHONE)
    await signIn(page, baseURL!, ADMIN)
    await page.goto('/admin/content')

    const threadRow = page.getByRole('row').filter({ hasText: 'Spam' }).first()
    const pollRow = page
        .getByRole('row')
        .filter({ hasText: /off-topic/i })
        .first()
    await expect(threadRow).toBeVisible()
    await expect(pollRow).toBeVisible()
    await threadRow.scrollIntoViewIfNeeded()
    await expectNoSidewaysScroll(page)
    await shot(page, 'phone-admin-reports')

    // Both actions fit inside the table: nothing is cut off at the right edge
    const table = page.getByRole('table', { name: 'Content reports' })
    const tableBox = (await table.boundingBox())!
    for (const button of [
        threadRow.getByRole('button', { name: 'Dismiss this thread report' }),
        threadRow.getByRole('button', { name: 'Remove the reported thread' }),
    ]) {
        const box = (await button.boundingBox())!
        expect(box.x + box.width).toBeLessThanOrEqual(tableBox.x + tableBox.width)
    }

    // A dismissed report leaves the Open list and shows as dismissed under All
    await threadRow.getByRole('button', { name: 'Dismiss this thread report' }).click()
    await expect(page.getByRole('row').filter({ hasText: 'Spam' })).toHaveCount(0)

    await pollRow.getByRole('button', { name: 'Remove the reported poll' }).click()
    const confirm = page.getByRole('dialog', { name: 'Remove this poll?' })
    await expect(confirm).toBeVisible()
    await shot(page, 'phone-admin-remove-confirm')
    await confirm.getByRole('button', { name: 'Remove content' }).click()
    await expect(confirm).toBeHidden()
    await expect(page.getByRole('row').filter({ hasText: /off-topic/i })).toHaveCount(0)
    await page.getByRole('button', { name: 'All', exact: true }).last().click()
    await expect(page.getByText(/^Dismissed/)).toBeVisible()
    await expect(page.getByText(/^Content removed/)).toBeVisible()
    await shot(page, 'phone-admin-reports-reviewed')

    // The thread is still there, the poll is gone
    expect((await page.request.get(`/api/threads/${threadId}`)).status()).toBe(200)
    expect((await page.request.get(`/api/polls/${pollId}`)).status()).toBe(404)
    await page.close()
})
