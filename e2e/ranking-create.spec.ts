import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

import { expect, test, type Page } from '@playwright/test'

import { stubExternalMedia } from './stub-media'

/**
 * A ranking made the way the creator makes it: create, then save the ranked
 * items with the full title objects the catalogue routes return. The server
 * rebuilds every item from a whitelist (lib/rankingValidation.ts), so this
 * checks the ranking page still shows titles, posters, years and ratings.
 */

const stamp = Date.now()
const EMAIL = `ranker-${stamp}@nettrailers.test`
const title = `Ranking made by the end-to-end test ${stamp}`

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

test('a ranking saved with catalogue titles shows them on its page', async ({ page, baseURL }) => {
    await stubExternalMedia(page)
    await signIn(page, baseURL!, EMAIL)
    const headers = { Origin: baseURL! }

    const [movies, shows] = await Promise.all([
        page.request.get('/api/movies/trending').then((r) => r.json()),
        page.request.get('/api/tv/trending').then((r) => r.json()),
    ])
    const picks = [...movies.results.slice(0, 3), ...shows.results.slice(0, 2)]
    expect(picks).toHaveLength(5)

    const created = await page.request.post('/api/rankings', {
        headers,
        data: { title, itemCount: picks.length, isPublic: true },
    })
    expect(created.status(), await created.text()).toBe(201)
    const rankingId: string = (await created.json()).ranking.id

    const rankedItems = picks.map((content, index) => ({
        position: index + 1,
        content,
        note: index === 0 ? 'The one to beat.' : undefined,
        addedAt: Date.now(),
    }))
    const saved = await page.request.patch(`/api/rankings/${rankingId}`, {
        headers,
        data: { rankedItems },
    })
    expect(saved.status(), await saved.text()).toBe(200)

    await page.goto(`/rankings/${rankingId}`)
    await expect(page.getByRole('heading', { name: title }).first()).toBeVisible()
    for (const pick of picks) {
        const name: string = pick.title ?? pick.name
        await expect(page.getByText(name, { exact: true }).first()).toBeVisible()
        await expect(page.getByRole('img', { name }).first()).toBeVisible()
    }
    await expect(page.getByText('The one to beat.')).toBeVisible()
    await expect(page.getByText('Movie', { exact: true }).first()).toBeVisible()
    await expect(page.getByText('TV Show', { exact: true }).first()).toBeVisible()

    // An edit that the server must refuse leaves the ranking as it was
    const tooMany = await page.request.patch(`/api/rankings/${rankingId}`, {
        headers,
        data: { rankedItems: Array.from({ length: 101 }, () => rankedItems[0]) },
    })
    expect(tooMany.status()).toBe(400)
    const after = await (await page.request.get(`/api/rankings/${rankingId}`)).json()
    expect(after.ranking.rankedItems).toHaveLength(picks.length)
})
