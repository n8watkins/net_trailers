/**
 * @jest-environment node
 *
 * Parallel wrong PIN guesses must spend the attempt budget before bcrypt runs,
 * on verify, change and delete. Real in-memory libSQL and the real route.
 */

import { readFileSync, readdirSync } from 'fs'
import path from 'path'

import { sql } from 'drizzle-orm'
import { NextRequest } from 'next/server'

import { auth } from '@/auth'
import { db } from '@/db'
import { setPIN } from '@/db/queries/childSafety'
import { rateLimits, users } from '@/db/schema'

import { DELETE, POST } from '@/app/api/child-safety/pin/route'

jest.mock('@/lib/cloudflare/env', () => ({ cloudflareEnv: () => undefined }))

const mockAuth = auth as unknown as jest.Mock
const USER = 'pin-user'

const post = (action: string, body: unknown) =>
    POST(
        new NextRequest(`https://nt.example/api/child-safety/pin?action=${action}`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(body),
        })
    )
const del = (body: unknown) =>
    DELETE(
        new NextRequest('https://nt.example/api/child-safety/pin', {
            method: 'DELETE',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(body),
        })
    )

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
    await db.insert(users).values({ id: USER, email: 'pin@example.com', name: 'Pin' })
})

beforeEach(async () => {
    await db.delete(rateLimits)
    await setPIN(USER, '1234')
    mockAuth.mockResolvedValue({
        user: { id: USER, email: 'pin@example.com', isAdmin: false, signedInAt: Date.now() },
        expires: new Date(Date.now() + 86400000).toISOString(),
    })
})

const statuses = (rs: Response[]) => rs.map((r) => r.status).sort()
const burst = (fn: () => Promise<Response>) => Promise.all(Array.from({ length: 12 }, fn))

describe('PIN attempt budget under parallel requests', () => {
    it('verify checks at most 5 wrong guesses', async () => {
        const rs = await burst(() => post('verify', { pin: '9999' }))
        expect(statuses(rs).filter((s) => s === 401)).toHaveLength(5)
        expect(statuses(rs).filter((s) => s === 429)).toHaveLength(7)
    })

    it('change checks at most 5 wrong guesses', async () => {
        const rs = await burst(() => post('change', { currentPin: '9999', newPin: '4321' }))
        expect(statuses(rs).filter((s) => s === 401)).toHaveLength(5)
        expect(statuses(rs).filter((s) => s === 429)).toHaveLength(7)
    })

    it('delete checks at most 5 wrong guesses', async () => {
        const rs = await burst(() => del({ pin: '9999' }))
        expect(statuses(rs).filter((s) => s === 401)).toHaveLength(5)
        expect(statuses(rs).filter((s) => s === 429)).toHaveLength(7)
    })

    it('a correct PIN resets the counter', async () => {
        for (let i = 0; i < 4; i++) expect((await post('verify', { pin: '9999' })).status).toBe(401)
        expect((await post('verify', { pin: '1234' })).status).toBe(200)
        for (let i = 0; i < 5; i++) expect((await post('verify', { pin: '9999' })).status).toBe(401)
        expect((await post('verify', { pin: '9999' })).status).toBe(429)
    })
})
