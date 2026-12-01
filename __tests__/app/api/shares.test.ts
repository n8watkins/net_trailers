/**
 * @jest-environment node
 *
 * Collection share links, through the real routes and an in-memory libSQL:
 * - ids of both shapes (UUIDs and the old short ids) are accepted, nothing else;
 * - a link holds the collection's saved titles, card fields only, and opens
 *   for anyone with a bounded payload and no owner id or email;
 * - Child Safety Mode applies to the titles as on every content route;
 * - an expired, switched-off or unknown link answers 404;
 * - switching a link back on respects the active-link limit.
 */

import { readFileSync, readdirSync } from 'fs'
import path from 'path'

import { eq, sql } from 'drizzle-orm'
import { NextRequest } from 'next/server'

import { auth } from '@/auth'
import { db } from '@/db'
import { profiles, rateLimits, shares, users } from '@/db/schema'
import { saveUserPreferences } from '@/db/queries/userPreferences'
import type { UserList } from '@/types/collections'
import { isValidShareId, SHARE_CONSTRAINTS } from '@/types/sharing'
import { canShareCollection, toSharedTitles } from '@/utils/sharedTitles'

import { POST as createPOST } from '@/app/api/shares/create/route'
import { GET as shareGET, POST as viewPOST } from '@/app/api/shares/[shareId]/route'
import { PATCH as togglePATCH } from '@/app/api/shares/[shareId]/toggle/route'
import { POST as refreshPOST } from '@/app/api/shares/[shareId]/refresh/route'

let guestCookie: string | undefined
jest.mock('next/headers', () => ({
    cookies: async () => ({
        get: (name: string) =>
            name === 'nettrailer_child_safety' && guestCookie !== undefined
                ? { name, value: guestCookie }
                : undefined,
        set: jest.fn(),
    }),
    headers: async () => new Headers({ host: 'nt.example' }),
}))
jest.mock('@/lib/cloudflare/env', () => ({ cloudflareEnv: () => undefined }))

const mockAuth = auth as unknown as jest.Mock
const OWNER = 'share-owner'
const OTHER = 'share-other'

const signIn = (id: string | null) =>
    mockAuth.mockResolvedValue(
        id
            ? {
                  user: { id, email: `${id}@secret.test`, isAdmin: false, signedInAt: Date.now() },
                  expires: new Date(Date.now() + 86400000).toISOString(),
              }
            : null
    )

const req = (url: string, method = 'GET', body?: unknown) =>
    new NextRequest(`https://nt.example${url}`, {
        method,
        headers: { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.7' },
        body: body === undefined ? undefined : JSON.stringify(body),
    })
const ctx = (shareId: string) => ({ params: Promise.resolve({ shareId }) })

/* ------------------------------------------------------------------ */
/*  Titles: a PG film, an R film, a kids show, a mature show           */
/* ------------------------------------------------------------------ */

const film = (id: number, title: string) => ({
    id,
    media_type: 'movie' as const,
    title,
    original_title: title,
    overview: 'A long overview the share page does not need.',
    poster_path: `/poster-${id}.jpg`,
    backdrop_path: `/backdrop-${id}.jpg`,
    release_date: '2020-05-01',
    vote_average: 7.1,
    vote_count: 1200,
    popularity: 55,
    genre_ids: [35],
    original_language: 'en',
    origin_country: ['US'],
    credits: { cast: [{ id: 1, name: 'Someone' }], crew: [] },
})
const show = (id: number, name: string) => ({
    id,
    media_type: 'tv' as const,
    name,
    original_name: name,
    overview: 'x',
    poster_path: `/poster-${id}.jpg`,
    backdrop_path: null,
    first_air_date: '2019-01-01',
    vote_average: 8,
    vote_count: 10,
    popularity: 5,
    genre_ids: [16],
    original_language: 'en',
    origin_country: ['US'],
})

const FAMILY = film(901, 'Fixture Family Film')
const R_FILM = film(902, 'Fixture R Film')
const KIDS = show(903, 'Fixture Kids Show')
const MATURE = show(904, 'Fixture Mature Show')
const CERT: Record<number, string> = { 901: 'PG', 902: 'R' }
const TV_RATING: Record<number, string> = { 903: 'TV-Y', 904: 'TV-MA' }

const collection = (id: string, items: unknown[], extra: Partial<UserList> = {}): UserList => ({
    id,
    name: `Collection ${id}`,
    items: items as UserList['items'],
    createdAt: 1,
    updatedAt: 1,
    collectionType: 'manual',
    displayAsRow: true,
    order: 0,
    enabled: true,
    ...extra,
})

async function saveCollections(userId: string, lists: UserList[], childSafetyMode = false) {
    await saveUserPreferences(userId, {
        userCreatedWatchlists: lists,
        childSafetyMode,
    } as never)
}

const realFetch = global.fetch
beforeAll(async () => {
    const migDir = path.join(process.cwd(), 'db/migrations')
    for (const file of readdirSync(migDir)
        .filter((f) => f.endsWith('.sql'))
        .sort()) {
        const statements = readFileSync(path.join(migDir, file), 'utf-8')
            .split('--> statement-breakpoint')
            .map((s) => s.trim())
            .filter(Boolean)
        for (const stmt of statements) await db.run(sql.raw(stmt))
    }
    await db.insert(users).values([
        { id: OWNER, email: 'owner@secret.test', name: 'Owner Account' },
        { id: OTHER, email: 'other@secret.test', name: 'Other' },
    ])
    await db.insert(profiles).values({
        userId: OWNER,
        displayName: 'Mia',
        createdAt: 1,
        updatedAt: 1,
    })

    // A fake TMDB for Child Safety Mode's rating lookups
    global.fetch = jest.fn(async (input: RequestInfo | URL) => {
        const url =
            typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
        let m: RegExpMatchArray | null
        let body: unknown = {}
        if ((m = url.match(/\/movie\/(\d+)\/release_dates/))) {
            body = {
                results: [
                    {
                        iso_3166_1: 'US',
                        release_dates: [{ certification: CERT[Number(m[1])] ?? 'PG' }],
                    },
                ],
            }
        } else if ((m = url.match(/\/tv\/(\d+)\/content_ratings/))) {
            body = { results: [{ iso_3166_1: 'US', rating: TV_RATING[Number(m[1])] ?? 'TV-G' }] }
        }
        return new Response(JSON.stringify(body), {
            status: 200,
            headers: { 'content-type': 'application/json' },
        })
    }) as typeof fetch
})
afterAll(() => {
    global.fetch = realFetch
})

beforeEach(async () => {
    await db.delete(shares)
    await db.delete(rateLimits)
    guestCookie = undefined
    signIn(OWNER)
    await saveCollections(OWNER, [
        collection('mixed', [FAMILY, R_FILM, KIDS, MATURE]),
        collection('empty-genre', [], { collectionType: 'tmdb-genre', genres: ['action'] }),
    ])
    for (const method of ['log', 'warn', 'error'] as const) {
        jest.spyOn(console, method).mockImplementation(() => undefined)
    }
})
afterEach(() => jest.restoreAllMocks())

async function createLink(body: Record<string, unknown> = {}) {
    const res = await createPOST(
        req('/api/shares/create', 'POST', { collectionId: 'mixed', ...body })
    )
    const json = await res.json()
    return { res, json, shareId: json.shareId as string }
}

async function openLink(shareId: string, query = '') {
    const res = await shareGET(req(`/api/shares/${shareId}${query}`), ctx(shareId))
    return { res, json: await res.json() }
}

/* ------------------------------------------------------------------ */

describe('isValidShareId', () => {
    it.each([
        '3f2b8c1e-9a4d-4e7f-8b2a-1c3d5e7f9a0b',
        '3F2B8C1E-9A4D-4E7F-8B2A-1C3D5E7F9A0B',
        'abcd1234',
        'A_b-C_d-1234567890abcdefghijklmn',
    ])('accepts %s', (id) => {
        expect(isValidShareId(id)).toBe(true)
    })

    it.each([
        ['too short', 'abc1234'],
        ['too long for an old id and not a UUID', 'a'.repeat(33)],
        ['a UUID with a non-hex digit', '3f2b8c1e-9a4d-4e7f-8b2a-1c3d5e7f9a0z'],
        ['a UUID with an extra group', '3f2b8c1e-9a4d-4e7f-8b2a-1c3d5e7f9a0b-1234'],
        ['a path', '../../etc/passwd'],
        ['a query', 'abcd1234?x=1'],
        ['spaces', 'abcd 1234'],
        ['empty', ''],
    ])('rejects %s', (_name, id) => {
        expect(isValidShareId(id)).toBe(false)
    })

    it('rejects values that are not strings', () => {
        expect(isValidShareId(undefined)).toBe(false)
        expect(isValidShareId(12345678)).toBe(false)
        expect(isValidShareId(['abcd1234'])).toBe(false)
    })
})

describe('which collections offer Share', () => {
    it('offers it for a saved collection with saved titles only', () => {
        expect(canShareCollection(collection('mixed', [FAMILY]))).toBe(true)
        expect(canShareCollection(collection('genre', [], { collectionType: 'tmdb-genre' }))).toBe(
            false
        )
        expect(canShareCollection(collection('default-watchlist', [FAMILY]))).toBe(false)
        expect(canShareCollection(collection('junk', [{ id: 'x' }, { id: 5 }]))).toBe(false)
    })

    it('reads a title saved without media_type by its title or name field', () => {
        const { media_type: _m, ...noType } = KIDS
        expect(toSharedTitles([noType])).toEqual([
            expect.objectContaining({ id: 903, media_type: 'tv', name: 'Fixture Kids Show' }),
        ])
        // and keeps each title once
        expect(toSharedTitles([FAMILY, FAMILY, KIDS])).toHaveLength(2)
    })
})

describe('creating a link', () => {
    it('makes a UUID link that opens, holding card fields only', async () => {
        const { res, json, shareId } = await createLink()
        expect(res.status).toBe(200)
        expect(shareId).toMatch(/^[0-9a-f-]{36}$/)
        expect(json.shareUrl).toBe(`https://nt.example/shared/${shareId}`)
        expect(json.share.itemCount).toBe(4)

        const [row] = await db.select().from(shares).where(eq(shares.id, shareId))
        const stored = JSON.stringify(row.snapshot)
        expect(stored).not.toContain('overview')
        expect(stored).not.toContain('credits')
        expect(row.snapshot).not.toHaveProperty('collection')

        // The link made a moment ago opens (UUIDs used to fail the id check)
        const opened = await openLink(shareId)
        expect(opened.res.status).toBe(200)
    })

    it('refuses a collection with no saved titles', async () => {
        const res = await createPOST(
            req('/api/shares/create', 'POST', { collectionId: 'empty-genre' })
        )
        expect(res.status).toBe(400)
        expect(await db.select().from(shares)).toHaveLength(0)
    })

    it('answers 404 for a collection the user does not have', async () => {
        signIn(OTHER)
        const res = await createPOST(req('/api/shares/create', 'POST', { collectionId: 'mixed' }))
        expect(res.status).toBe(404)
    })

    it.each([
        ['no collectionId', {}],
        ['an unknown expiry', { collectionId: 'mixed', expiresIn: 'forever' }],
        ['an expiry that is an object key', { collectionId: 'mixed', expiresIn: 'toString' }],
        ['a non-boolean allowDuplicates', { collectionId: 'mixed', allowDuplicates: 'yes' }],
        ['a non-boolean showOwnerName', { collectionId: 'mixed', settings: { showOwnerName: 1 } }],
    ])('answers 400 for %s', async (_name, body) => {
        const res = await createPOST(req('/api/shares/create', 'POST', body))
        expect(res.status).toBe(400)
    })

    it('needs a session', async () => {
        signIn(null)
        const res = await createPOST(req('/api/shares/create', 'POST', { collectionId: 'mixed' }))
        expect(res.status).toBe(401)
    })
})

describe('GET /api/shares/[shareId]', () => {
    it('gives anyone the name, the owner name and the titles, and nothing private', async () => {
        const { shareId } = await createLink()
        signIn(null)
        const { res, json } = await openLink(shareId)
        expect(res.status).toBe(200)
        expect(res.headers.get('cache-control')).toBe('private, no-store')

        const data = json.data
        expect(data.share).toEqual({
            id: shareId,
            collectionName: 'Collection mixed',
            itemCount: 4,
            createdAt: expect.any(Number),
            expiresAt: null,
        })
        expect(data.ownerName).toBe('Mia')
        expect(data.canDuplicate).toBe(true)
        expect(data.titles.map((t: { id: number }) => t.id)).toEqual([901, 902, 903, 904])
        expect(data.titles[0]).toEqual({
            id: 901,
            media_type: 'movie',
            title: 'Fixture Family Film',
            poster_path: '/poster-901.jpg',
            backdrop_path: '/backdrop-901.jpg',
            release_date: '2020-05-01',
            vote_average: 7.1,
            genre_ids: [35],
        })
        expect(data.titles[2]).toMatchObject({ media_type: 'tv', name: 'Fixture Kids Show' })

        const text = JSON.stringify(json)
        expect(text).not.toContain(OWNER)
        expect(text).not.toContain('secret.test')
        expect(text).not.toContain('overview')
    })

    it.each([
        ['the default "User"', 'User', null],
        ['an empty display name', '   ', null],
        ['no display name and no account name', null, null],
    ])(
        'leaves the owner name out when the owner has %s',
        async (_case, displayName, accountName) => {
            await db.update(profiles).set({ displayName }).where(eq(profiles.userId, OWNER))
            await db.update(users).set({ name: accountName }).where(eq(users.id, OWNER))
            try {
                const { shareId } = await createLink()
                const { json } = await openLink(shareId)
                expect(json.data.ownerName).toBeUndefined()
                expect(JSON.stringify(json)).not.toMatch(/Anonymous|"User"/)
            } finally {
                await db
                    .update(profiles)
                    .set({ displayName: 'Mia' })
                    .where(eq(profiles.userId, OWNER))
                await db.update(users).set({ name: 'Owner Account' }).where(eq(users.id, OWNER))
            }
        }
    )

    it("falls back to the account's own name when the profile has none", async () => {
        await db.update(profiles).set({ displayName: 'User' }).where(eq(profiles.userId, OWNER))
        try {
            const { shareId } = await createLink()
            expect((await openLink(shareId)).json.data.ownerName).toBe('Owner Account')
        } finally {
            await db.update(profiles).set({ displayName: 'Mia' }).where(eq(profiles.userId, OWNER))
        }
    })

    it('leaves the owner name out when the owner switched it off', async () => {
        const { shareId } = await createLink({ settings: { showOwnerName: false } })
        const { json } = await openLink(shareId)
        expect(json.data.ownerName).toBeUndefined()
    })

    it(`returns at most ${SHARE_CONSTRAINTS.MAX_SHARED_TITLES} titles`, async () => {
        const many = Array.from({ length: 260 }, (_, i) => film(10_000 + i, `Film ${i}`))
        await saveCollections(OWNER, [collection('big', many)])
        const { shareId } = await createLink({ collectionId: 'big' })
        const { json } = await openLink(shareId)
        expect(json.data.share.itemCount).toBe(260)
        expect(json.data.titles).toHaveLength(SHARE_CONSTRAINTS.MAX_SHARED_TITLES)
        expect(json.data.titles[0].id).toBe(10_000)
    })

    it('reads an old link, with a short id and whole title objects in its snapshot', async () => {
        await db.insert(shares).values({
            id: 'oldShare_1234',
            collectionId: 'mixed',
            userId: OWNER,
            collectionName: 'Old one',
            itemCount: 2,
            createdAt: 1,
            isActive: true,
            viewCount: 0,
            allowDuplicates: false,
            settings: { visibility: 'link-only', showOwnerName: false, allowComments: false },
            snapshot: { items: [FAMILY, KIDS] as never, collection: {} as never },
        })
        const { res, json } = await openLink('oldShare_1234')
        expect(res.status).toBe(200)
        expect(json.data.titles).toHaveLength(2)
        expect(JSON.stringify(json)).not.toContain('overview')
        expect(json.data.canDuplicate).toBe(false)
    })

    describe('Child Safety Mode', () => {
        const ids = (json: { data: { titles: { id: number }[] } }) =>
            json.data.titles.map((t) => t.id)

        it('shows every title when the mode is off', async () => {
            const { shareId } = await createLink()
            signIn(null)
            expect(ids((await openLink(shareId)).json)).toEqual([901, 902, 903, 904])
        })

        it('hides mature titles for a guest whose browser has the mode on', async () => {
            const { shareId } = await createLink()
            signIn(null)
            guestCookie = 'true'
            expect(ids((await openLink(shareId)).json)).toEqual([901, 903])
        })

        it('hides them for a signed-in visitor whose account has the mode on', async () => {
            const { shareId } = await createLink()
            await saveCollections(OTHER, [], true)
            signIn(OTHER)
            const { json } = await openLink(shareId)
            expect(ids(json)).toEqual([901, 903])
            expect(json.data.share.itemCount).toBe(4)
            expect(JSON.stringify(json)).not.toContain('Fixture R Film')
            expect(JSON.stringify(json)).not.toContain('Fixture Mature Show')
        })

        it('hides them when the page asks for it', async () => {
            const { shareId } = await createLink()
            signIn(null)
            expect(ids((await openLink(shareId, '?childSafetyMode=true')).json)).toEqual([901, 903])
        })

        it('still hides them when the mode is on and the page asks for false', async () => {
            const { shareId } = await createLink()
            signIn(null)
            guestCookie = 'true'
            expect(ids((await openLink(shareId, '?childSafetyMode=false')).json)).toEqual([
                901, 903,
            ])
        })
    })

    it('answers 404 for an expired link', async () => {
        const { shareId } = await createLink({ expiresIn: '7days' })
        await db
            .update(shares)
            .set({ expiresAt: Date.now() - 1000 })
            .where(eq(shares.id, shareId))
        expect((await openLink(shareId)).res.status).toBe(404)
        expect((await viewPOST(req(`/api/shares/${shareId}`, 'POST'), ctx(shareId))).status).toBe(
            404
        )
    })

    it('answers 404 for a link the owner switched off', async () => {
        const { shareId } = await createLink()
        const off = await togglePATCH(
            req(`/api/shares/${shareId}/toggle`, 'PATCH', { isActive: false }),
            ctx(shareId)
        )
        expect(off.status).toBe(200)
        signIn(null)
        expect((await openLink(shareId)).res.status).toBe(404)
    })

    it('answers 404 for an unknown or malformed id', async () => {
        expect((await openLink('3f2b8c1e-9a4d-4e7f-8b2a-1c3d5e7f9a0b')).res.status).toBe(404)
        expect((await openLink('bad id!')).res.status).toBe(404)
    })
})

describe('PATCH /api/shares/[shareId]/toggle', () => {
    const toggle = (shareId: string, isActive: unknown) =>
        togglePATCH(req(`/api/shares/${shareId}/toggle`, 'PATCH', { isActive }), ctx(shareId))

    async function insertShares(count: number, isActive: boolean) {
        await db.insert(shares).values(
            Array.from({ length: count }, (_, i) => ({
                collectionId: 'mixed',
                userId: OWNER,
                collectionName: `Link ${i}`,
                itemCount: 1,
                createdAt: i,
                isActive,
                viewCount: 0,
                allowDuplicates: true,
                snapshot: { items: [FAMILY] as never },
            }))
        )
    }

    it('refuses to switch a link on when the owner already has the most active links', async () => {
        await insertShares(SHARE_CONSTRAINTS.MAX_ACTIVE_SHARES, true)
        await insertShares(1, false)
        const [offRow] = await db.select().from(shares).where(eq(shares.isActive, false))

        const res = await toggle(offRow.id, true)
        expect(res.status).toBe(409)
        const [after] = await db.select().from(shares).where(eq(shares.id, offRow.id))
        expect(after.isActive).toBe(false)

        // Switching one off makes room
        const [onRow] = await db.select().from(shares).where(eq(shares.isActive, true)).limit(1)
        expect((await toggle(onRow.id, false)).status).toBe(200)
        expect((await toggle(offRow.id, true)).status).toBe(200)
    })

    it('lets an active link be switched on again (no change) at the limit', async () => {
        await insertShares(SHARE_CONSTRAINTS.MAX_ACTIVE_SHARES, true)
        const [onRow] = await db.select().from(shares).limit(1)
        expect((await toggle(onRow.id, true)).status).toBe(200)
    })

    it("answers 403 for someone else's link and 400 for a non-boolean", async () => {
        await insertShares(1, false)
        const [row] = await db.select().from(shares)
        expect((await toggle(row.id, 'yes')).status).toBe(400)
        signIn(OTHER)
        expect((await toggle(row.id, true)).status).toBe(403)
    })

    it('answers 404 for a link that does not exist', async () => {
        expect((await toggle('3f2b8c1e-9a4d-4e7f-8b2a-1c3d5e7f9a0b', true)).status).toBe(404)
    })
})

describe('POST /api/shares/[shareId]/refresh', () => {
    const refresh = (shareId: string) =>
        refreshPOST(req(`/api/shares/${shareId}/refresh`, 'POST'), ctx(shareId))

    it("updates the link to the collection's titles and name now", async () => {
        const { shareId } = await createLink()
        await saveCollections(OWNER, [collection('mixed', [KIDS], { name: 'Renamed' })])
        const res = await refresh(shareId)
        expect(res.status).toBe(200)
        expect((await res.json()).share.itemCount).toBe(1)

        const { json } = await openLink(shareId)
        expect(json.data.share.collectionName).toBe('Renamed')
        expect(json.data.titles.map((t: { id: number }) => t.id)).toEqual([903])
    })

    it('refuses when the collection has no saved titles now, and keeps the old ones', async () => {
        const { shareId } = await createLink()
        await saveCollections(OWNER, [collection('mixed', [])])
        expect((await refresh(shareId)).status).toBe(400)
        expect((await openLink(shareId)).json.data.titles).toHaveLength(4)
    })

    it("answers 403 for someone else's link", async () => {
        const { shareId } = await createLink()
        signIn(OTHER)
        expect((await refresh(shareId)).status).toBe(403)
    })
})
