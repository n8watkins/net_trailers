import { mkdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'

import { expect, test, type Browser, type Page } from '@playwright/test'

import { stubExternalMedia } from './stub-media'
import { titleWindow } from './title-window'

/**
 * Sharing a collection by link, as a person does it: an owner puts a title in
 * a collection, makes a link from the collection's page, and someone who is
 * not signed in opens that link on a phone and sees the collection's name,
 * its titles and their posters, with nothing wider than the screen.
 */

const stamp = Date.now()
const EMAIL = `share-${stamp}@nettrailers.test`
const COLLECTION = `Shared Picks ${stamp}`.slice(0, 40)
const SHOTS = join(process.cwd(), '.e2e', 'shots')

const PHONE = {
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 2,
}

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
    await page.screenshot({ path: join(SHOTS, `${name}.png`), fullPage: true })
}

/**
 * Open the hero slide at `index` (1-based) by its thumbnail, so the title does
 * not depend on where the 8-second auto-advance happens to be
 * (the same steps as e2e/signed-in.spec.ts).
 */
async function openHeroSlide(page: Page, index: number): Promise<string> {
    await page.goto('/')
    await page.waitForLoadState('networkidle')
    const thumb = page.getByRole('button', { name: new RegExp(`^Go to slide ${index}: `) })
    const label = (await thumb.getAttribute('aria-label')) ?? ''
    const slideTitle = label.replace(/^Go to slide \d+: /, '')
    const title = titleWindow(page).locator('h3').first()
    await expect(async () => {
        if (await title.isVisible()) await page.keyboard.press('Escape')
        await thumb.click()
        await expect(page.locator('h1', { hasText: slideTitle }).first()).toBeVisible({
            timeout: 3_000,
        })
        await page
            .getByRole('button', { name: /More Info/i })
            .first()
            .click()
        await expect(title).toHaveText(slideTitle, { timeout: 3_000 })
    }).toPass({ timeout: 30_000 })
    return slideTitle
}

async function closeModal(page: Page) {
    await page.keyboard.press('Escape')
    await expect(page.getByRole('button', { name: 'Close modal' })).toBeHidden()
}

interface SavedTitle {
    id: number
    media_type?: string
    title?: string
    name?: string
    poster_path?: string | null
}

/** The collection's saved titles, read back from the server. */
async function savedTitles(page: Page): Promise<SavedTitle[]> {
    const prefs = (await (await page.request.get('/api/user/preferences')).json()).preferences
    const list = (prefs?.userCreatedWatchlists ?? []).find(
        (l: { name: string }) => l.name === COLLECTION
    )
    return list?.items ?? []
}

/**
 * The poster's alt text a title card gives it: "<title> Movie" or "<name> TV Show"
 * (a title saved without media_type is a show when it has only a name).
 */
function posterName(item: SavedTitle): string {
    const isShow = item.media_type === 'tv' || (!item.media_type && !item.title && !!item.name)
    return isShow ? `${item.name} TV Show` : `${item.title} Movie`
}

async function openSignedOutPhone(browser: Browser, baseURL: string) {
    const context = await browser.newContext({
        ...PHONE,
        baseURL,
        storageState: {
            cookies: [],
            origins: [
                {
                    origin: baseURL,
                    localStorage: [{ name: 'nettrailers-welcome-seen-v1', value: 'e2e' }],
                },
            ],
        },
    })
    const phone = await context.newPage()
    await stubExternalMedia(phone)
    return { context, phone }
}

test.describe.configure({ mode: 'serial' })

let page: Page
let shareUrl = ''

test.beforeAll(async ({ browser, baseURL }) => {
    page = await browser.newPage()
    await stubExternalMedia(page)
    await signIn(page, baseURL!, EMAIL)
})

test.afterAll(async () => {
    await page.close()
})

test('an owner makes a share link from the collection page', async () => {
    // A collection with a title in it, made the way signed-in.spec.ts does:
    // "More Like <title>  + New Collection" from a hero title that has similar titles.
    const modal = titleWindow(page)
    const newCollection = modal.getByRole('button', { name: /New Collection/ }).first()
    let heroTitle = ''
    for (let slide = 1; slide <= 5; slide++) {
        heroTitle = await openHeroSlide(page, slide)
        const found = await newCollection.waitFor({ state: 'visible', timeout: 8_000 }).then(
            () => true,
            () => false
        )
        if (found) break
        await closeModal(page)
    }
    await newCollection.click()
    await page.getByRole('heading', { name: `More Like ${heroTitle}`, level: 1 }).click()
    const name = page.getByPlaceholder('Collection name')
    await name.fill(COLLECTION)
    await name.press('Enter')
    await page.getByRole('button', { name: /^Create Collection$/ }).click()
    await expect(page.getByRole('heading', { name: COLLECTION })).toBeHidden()
    await closeModal(page)
    await page.waitForLoadState('networkidle')
    await expect.poll(async () => (await savedTitles(page)).length).toBeGreaterThan(0)

    // Its page offers Share; the dialog makes the link
    await page.goto('/collections')
    await page.getByText(COLLECTION).first().click()
    await expect(page.getByRole('heading', { name: COLLECTION, level: 1 })).toBeVisible()
    await page.getByRole('button', { name: 'Share', exact: true }).click()

    const dialog = page.getByRole('dialog', { name: 'Share collection' })
    await expect(dialog).toBeVisible()
    await expect(dialog.getByRole('switch', { name: 'Show my name' })).toBeVisible()
    await shot(page, 'share-dialog-create')
    await dialog.getByRole('button', { name: 'Create link' }).click()

    const link = dialog.getByLabel('Link', { exact: true })
    await expect(link).toHaveValue(/\/shared\/[0-9a-f-]{36}$/)
    await expect(dialog.getByText('Active', { exact: true })).toBeVisible()
    shareUrl = await link.inputValue()
    await shot(page, 'share-dialog-link')

    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
})

test('anyone opens the link on a phone and sees the titles', async ({ browser, baseURL }) => {
    expect(shareUrl).not.toBe('')
    const items = (await savedTitles(page)).filter((item) => item.poster_path)
    expect(items.length).toBeGreaterThan(0)

    const { context, phone } = await openSignedOutPhone(browser, baseURL!)
    try {
        await phone.goto(new URL(shareUrl).pathname)

        await expect(phone.getByRole('heading', { name: COLLECTION, level: 1 })).toBeVisible()
        await expect(phone.getByText('Shared collection', { exact: true })).toBeVisible()
        // Signed out: the copy button asks to sign in first
        await expect(phone.getByRole('button', { name: 'Sign in to save a copy' })).toBeVisible()

        // Each saved title shows as a card with its poster (the first few checked)
        for (const item of items.slice(0, 4)) {
            const poster = phone.getByRole('img', { name: posterName(item) }).first()
            await poster.scrollIntoViewIfNeeded()
            await expect(poster).toBeVisible()
        }

        // Nothing is wider than the phone
        const [scrollWidth, width] = await phone.evaluate(() => [
            document.documentElement.scrollWidth,
            window.innerWidth,
        ])
        expect(scrollWidth).toBeLessThanOrEqual(width)

        await phone.evaluate(() => window.scrollTo(0, 0))
        await shot(phone, 'shared-collection-phone')
    } finally {
        await context.close()
    }
})

test('a link that does not exist says so', async ({ browser, baseURL }) => {
    const { context, phone } = await openSignedOutPhone(browser, baseURL!)
    try {
        await phone.goto('/shared/3f2b8c1e-9a4d-4e7f-8b2a-1c3d5e7f9a0b')
        await expect(phone.getByRole('heading', { name: 'This link does not work' })).toBeVisible()
        await expect(phone.getByRole('link', { name: 'Go to Home' })).toBeVisible()
        await shot(phone, 'shared-collection-missing')
    } finally {
        await context.close()
    }
})
